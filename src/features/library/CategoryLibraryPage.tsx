import { Link, useParams } from 'react-router-dom'
import { ArrowRight, BookOpen, ChevronRight } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import { useAcademicStore } from '@/stores/academicStore'
import { COURSES } from '@/data/courses'
import { canAccessCourseLibrary, courseLibraryUrl, groupLibraryCourses } from './libraryCatalogue'
import { CategoryIcon, LibraryBreadcrumb, useLibraryMaterials } from './LibraryResources'
import './course-library.css'

export function CategoryLibraryPage() {
  const { categoryId } = useParams()
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const group = groupLibraryCourses(COURSES.filter(course => canAccessCourseLibrary(course, user, settings))).find(item => item.category.id === categoryId)
  const { materials, loading, error, refresh } = useLibraryMaterials(undefined, !!group)
  if (!group) return <div className="panel empty-library"><BookOpen size={30} /><h1>Subject library unavailable</h1><p>Only subjects for your registered programme and open semester are available.</p><Link className="text-link" to="/app/library">Return to library</Link></div>
  const { category, courses } = group
  return <div className="page-enter course-library">
    <LibraryBreadcrumb items={[{ label: category.label }]} />
    <div className="page-heading"><div><span className="eyebrow">Subject library</span><h1>{category.label}</h1><p>{category.description}. Select a course to explore its topics.</p></div></div>
    <section className="panel library-stage-banner"><CategoryIcon category={category} /><div><h2>{courses.length} {courses.length === 1 ? 'course' : 'courses'}</h2><p>Organised by your registered level and semester.</p></div></section>
    {error && <div className="form-alert" role="alert">{error} <button onClick={refresh} className="text-link">Reload</button></div>}
    <section className="library-course-list" aria-label={`${category.label} courses`}>{courses.map(course => {
      const notes = materials.filter(material => material.courseId === course.id)
      const count = course.topics.filter(topic => notes.some(material => material.topicId === topic.id)).length
      return <Link key={course.id} to={courseLibraryUrl(course.id)} className="panel library-stage-card">
        <div className="library-stage-code">{course.code}</div><div className="library-stage-copy"><h2>{course.name}</h2><p>{course.level} level · {course.semester} semester · {course.topics.length} topics</p><span>{loading ? 'Checking resources…' : error ? 'Resource status unavailable' : notes.length ? `${notes.length} resources · ${count} topics with materials` : 'Awaiting published materials'}</span></div><ChevronRight size={20} className="library-card-arrow" aria-hidden="true" />
      </Link>
    })}</section>
    <Link to="/app/library" className="text-link library-stage-return">Browse other subjects <ArrowRight size={17} /></Link>
  </div>
}
