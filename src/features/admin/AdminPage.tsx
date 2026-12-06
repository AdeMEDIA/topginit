import { useEffect, useState } from 'react'
import { CalendarDays, FileText, BookOpen, Check, Upload, Eye, EyeOff, Image } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useAcademicStore } from '@/stores/academicStore'
import { COURSES } from '@/data/courses'
import { activeSemester } from '@/services/access'
import { listMaterials, publishMaterial, setMaterialPublished } from '@/services/materials'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import type { AcademicSettings, Semester } from '@/types/academic'
import type { Material, MaterialDraft } from '@/types/material'
import { FigureImportPanel } from './FigureImportPanel'
const LEVELS = ['100', '200', '300', '400', '500'] as const
const EMPTY_MATERIAL: MaterialDraft = { title: '', description: '', kind: 'document', courseId: null, body: '' }
const ADMIN_TABS = [
  { id: 'semester', label: 'Academic session', Icon: CalendarDays },
  { id: 'materials', label: 'Library materials', Icon: FileText },
  { id: 'figures', label: 'Course figures', Icon: Image },
  { id: 'courses', label: 'Question banks', Icon: BookOpen },
]

export function AdminPage() {
  const { settings, save, refresh } = useAcademicStore()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'semester'
  const [draft, setDraft] = useState<AcademicSettings>(settings)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [material, setMaterial] = useState<MaterialDraft>(EMPTY_MATERIAL)
  const [file, setFile] = useState<File>()
  const [fileKey, setFileKey] = useState(0)
  const [materials, setMaterials] = useState<Material[]>([])
  const [loadingMaterials, setLoadingMaterials] = useState(true)
  const [changedId, setChangedId] = useState('')
  useEffect(() => { setDraft(settings) }, [settings.revision])
  const loadMaterials = async () => {
    setLoadingMaterials(true)
    try { setMaterials(await listMaterials(true)) }
    catch (error) { setError(error instanceof Error ? error.message : 'Unable to load materials.') }
    finally { setLoadingMaterials(false) }
  }
  useEffect(() => { void loadMaterials() }, [])
  const saveSemester = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(''); setMessage('')
    try { await save(draft); setMessage('Academic session updated.') }
    catch (error) { setError(error instanceof Error ? error.message : 'Unable to save semester settings.') }
    finally { setSaving(false) }
  }
  const publish = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(''); setMessage('')
    try {
      await publishMaterial(material, file)
      setMaterial(EMPTY_MATERIAL); setFile(undefined); setFileKey(k => k + 1)
      setMessage('Material published.')
      await loadMaterials()
    } catch (error) { setError(error instanceof Error ? error.message : 'Unable to publish material.') }
    finally { setSaving(false) }
  }
  const changeVisibility = async (item: Material) => {
    setChangedId(item.id); setError(''); setMessage('')
    try { await setMaterialPublished(item.id, !item.published); await loadMaterials(); setMessage(item.published ? 'Material unpublished.' : 'Material published.') }
    catch (error) { setError(error instanceof Error ? error.message : 'Unable to update material.') }
    finally { setChangedId('') }
  }
  return <div className="page-enter space-y-6"><div className="page-heading"><div><span className="eyebrow">ADMINISTRATION</span><h1>Academic content</h1><p>Manage semester access and publish study materials.</p></div></div>
    <div className="material-tabs" role="group" aria-label="Admin sections">{ADMIN_TABS.map(({id,label,Icon}) => <button key={id} aria-pressed={tab === id} className={tab === id ? 'active' : ''} onClick={() => {setParams({ tab: id });setError('');setMessage('')}}><Icon size={16} />{label}</button>)}</div>
    {error && <div className="form-alert" role="alert">{error}</div>}
    {message && <div className="save-notice" role="status"><Check size={17} />{message}</div>}
    {tab === 'semester' && <form className="panel admin-form" onSubmit={saveSemester}><div className="section-heading"><div><h2>Semester access</h2><p>First-semester courses remain open for revision when second semester begins.</p></div></div>
      <Input label="Academic session" placeholder="e.g. 2026/2027" maxLength={40} value={draft.sessionName} onChange={e => setDraft(d => ({ ...d, sessionName: e.target.value }))} />
      <fieldset className="setup-field"><legend>School semester</legend><div className="mode-choices">{(['1st','2nd'] as const).map(semester => <button key={semester} type="button" aria-pressed={draft.semester === semester} className={draft.semester === semester ? 'selected' : ''} onClick={() => setDraft(d => ({ ...d, semester }))}><CalendarDays size={20} /><strong>{semester === '1st' ? 'First semester' : 'Second semester'}</strong><small>{semester === '1st' ? 'Second-semester courses are locked.' : 'Both semesters are available.'}</small></button>)}</div></fieldset>
      <details className="level-overrides"><summary>Set a different semester for a level</summary><p className="text-xs muted mt-3 mb-4">Leave a level on “Use school semester” unless it follows a different calendar.</p><div className="grid sm:grid-cols-2 gap-4">{LEVELS.map(level => <label className="admin-label" key={level}>{level} level<select value={draft.levelSemesters[level] ?? ''} onChange={e => { const value = e.target.value as Semester | ''; setDraft(d => {const levels = { ...d.levelSemesters }; if (value) levels[level] = value; else delete levels[level]; return {...d,levelSemesters:levels} }) }}><option value="">Use school semester</option><option value="1st">First semester</option><option value="2nd">Second semester</option></select></label>)}</div></details>
      <div className="semester-notice"><strong>Access after saving</strong><p>{LEVELS.map(level => level + 'L: ' + activeSemester(draft, level)).join(' · ')}</p><p>Only courses with published question banks can be practised.</p></div>
      <div className="flex flex-wrap gap-3"><Button type="submit" loading={saving}>Save semester settings</Button><Button type="button" variant="outline" onClick={async () => { await refresh(); setDraft(useAcademicStore.getState().settings) }}>Reload settings</Button></div>
      {settings.updatedAt && <p className="text-xs muted">Last updated {new Date(settings.updatedAt).toLocaleString('en-GB')}</p>}
    </form>}
    {tab === 'materials' && <div className="admin-material-layout"><form className="panel admin-form" onSubmit={publish}><h2 className="text-lg font-semibold">Publish a material</h2><label className="admin-label">Type<select aria-label="Type" value={material.kind} onChange={e => { setMaterial(m => ({ ...m, kind: e.target.value as Material['kind'] })); setFile(undefined); setFileKey(k => k + 1) }}><option value="document">PDF document</option><option value="note">Study note</option><option value="tip">Exam tip</option></select></label>
      <Input label="Title" required minLength={3} maxLength={120} value={material.title} onChange={e => setMaterial(m => ({ ...m, title:e.target.value }))} />
      <label className="admin-label">Course<select aria-label="Course" value={material.courseId ?? ''} onChange={e => setMaterial(m => ({ ...m, courseId:e.target.value || null }))}><option value="">General · All students</option>{COURSES.map(c => <option key={c.id} value={c.id}>{c.code} · {c.semester} semester</option>)}</select></label>
      <Input label="Short description" maxLength={240} value={material.description} onChange={e => setMaterial(m => ({ ...m, description:e.target.value }))} />
      {material.kind === 'document' ? <label className="upload-field"><Upload size={24} /><strong>PDF document</strong><span>Maximum size: 20 MB</span><input key={fileKey} type="file" accept=".pdf,application/pdf" required onChange={e => setFile(e.target.files?.[0])} /></label> : <label className="admin-label">Content<textarea aria-label="Content" required minLength={20} maxLength={50000} rows={10} value={material.body} onChange={e => setMaterial(m => ({ ...m, body:e.target.value }))} /><span>Separate paragraphs with a blank line.</span></label>}
      <Button type="submit" loading={saving}><Upload size={16} />Publish material</Button><p className="text-xs muted">Course materials follow the same semester and enrolment rules as practice.</p>
    </form><section className="panel admin-form"><h2 className="text-lg font-semibold">Published materials</h2>{loadingMaterials ? <p role="status" className="text-sm muted">Loading materials...</p> : materials.length ? <div className="admin-material-list">{materials.map(item => <article key={item.id}><div><strong>{item.title}</strong><p>{item.kind} · {item.courseId ? COURSES.find(c => c.id === item.courseId)?.code : 'General'} · {item.published ? 'Published' : 'Unpublished'}</p></div><button className="icon-button" disabled={changedId === item.id} aria-label={(item.published ? 'Unpublish ' : 'Publish ') + item.title} onClick={() => void changeVisibility(item)}>{item.published ? <EyeOff size={18} /> : <Eye size={18} />}</button></article>)}</div> : <p className="text-sm muted">No materials published yet. Use the form to add a document, note, or exam tip.</p>}</section></div>}
    {tab === 'courses' && <section className="panel admin-form"><div><h2 className="text-lg font-semibold">Question banks</h2><p className="text-sm muted mt-2">Review course counts before releasing a semester. New question files must be imported and validated before they appear as available.</p></div><div className="course-audit-list">{COURSES.map(c => <div key={c.id}><strong>{c.code}</strong><span>{c.level}L · {c.semester} semester</span><span className={c.qCount ? 'text-primary-500' : 'muted'}>{c.qCount ? c.qCount + ' questions' : 'Awaiting questions'}</span></div>)}</div></section>}
    {tab === 'figures' && <FigureImportPanel />}
  </div>
}
