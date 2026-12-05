import { supabase, localPreview } from '@/lib/backend'
import { DEFAULT_ACADEMIC, type AcademicSettings } from '@/types/academic'
const KEY = 'topg_academic_preview'
export async function readAcademic(): Promise<AcademicSettings> {
  if (supabase) {
    const [{ data, error }, { data: published }] = await Promise.all([
      supabase.from('academic_settings').select('*').eq('id', 'current').single(),
      supabase.from('courses').select('id'),
    ])
    if (error) throw new Error('Semester settings could not be loaded. Please retry.')
    return { id: 'current', sessionName: data.session_name, semester: data.semester, levelSemesters: data.level_semesters, revision: data.revision, updatedAt: data.updated_at, publishedCourseIds: (published ?? []).map(course => String(course.id)).sort() }
  }
  if (localPreview) {
    try {
      const data = JSON.parse(localStorage.getItem(KEY) || 'null')
      if (data && ['1st', '2nd'].includes(data.semester)) return { ...DEFAULT_ACADEMIC, ...data }
    } catch { /* Use the first-semester default for an empty preview. */ }
  }
  return { ...DEFAULT_ACADEMIC }
}
export async function saveAcademic(settings: AcademicSettings) {
  if (supabase) {
    const { data, error } = await supabase.rpc('set_academic_session', {
      p_session_name: settings.sessionName.trim(), p_semester: settings.semester,
      p_level_semesters: settings.levelSemesters, p_expected_revision: settings.revision,
    })
    if (error) throw new Error(error.message)
    if (!data) throw new Error('Settings changed in another session. Refresh before saving.')
  } else if (localPreview) {
    const current = await readAcademic()
    if (current.revision !== settings.revision) throw new Error('Settings changed in another tab. Refresh before saving.')
    localStorage.setItem(KEY, JSON.stringify({ ...settings, revision: settings.revision + 1, updatedAt: new Date().toISOString() }))
  } else throw new Error('The admin service is not configured.')
  return readAcademic()
}
