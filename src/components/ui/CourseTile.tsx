import { Link } from 'react-router-dom'
import { ArrowUpRight, Atom, Binary, Languages, Microscope, BookOpen, Bone, HeartPulse, FlaskConical, ChartNoAxesCombined, BriefcaseBusiness, BookText } from 'lucide-react'
import type { Course } from '@/types/course'
const ICONS = { gst102: Languages, phy102: Atom, cos102: Binary, mls102: Microscope, mls104: Microscope, ana201: Bone, ana203: Microscope, ana209: BookText, pio201: HeartPulse, pio203: HeartPulse, mcb201: Microscope, bch201: FlaskConical, bch203: FlaskConical, mls201: Microscope, sta201: ChartNoAxesCombined, ent211: BriefcaseBusiness, gst201: BookText, gst203: BookText }
export function CourseTile({ course, attempts = 0, score }: { course: Course; attempts?: number; score?: number }) {
  const Icon = ICONS[course.id as keyof typeof ICONS] ?? BookOpen
  return <Link to={'/app/practice/' + course.id} className={'course-tile course-' + course.id}>
    <div className="course-tile-top"><span className="course-icon"><Icon size={25} strokeWidth={1.6} /></span><span className="course-code">{course.code}</span><ArrowUpRight size={18} className="course-arrow" /></div>
    <h3>{course.name}</h3><p>{course.topics.length} topics <span>·</span> {course.qCount} questions</p>
    <div className="course-tile-bottom"><span>{attempts ? attempts + (attempts === 1 ? ' session completed' : ' sessions completed') : course.semester + ' semester'}</span><strong>{score !== undefined ? score + '% avg.' : 'Start practice'}</strong></div>
  </Link>
}
