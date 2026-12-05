import { LockKeyhole } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ACCESS_LABELS, ACCESS_MESSAGES, type CourseAccess } from '@/services/access'
export function CourseAccessNotice({ status }: { status: CourseAccess }) {
  return <div className="panel empty-library"><LockKeyhole size={30} /><h1>{ACCESS_LABELS[status]}</h1><p>{ACCESS_MESSAGES[status]}</p><Link className="text-link" to="/app/practice">Back to practice</Link></div>
}
