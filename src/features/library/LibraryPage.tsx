import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Bookmark, Search, FileText, ArrowUpRight, Download, GraduationCap, X } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import { useAcademicStore } from '@/stores/academicStore'
import { COURSES, getCourseById } from '@/data/courses'
import { canReadMaterial, downloadMaterial, getSavedMaterials, listMaterials, saveMaterialIds } from '@/services/materials'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import type { Material } from '@/types/material'
const KINDS = [{ id: 'all', label: 'All materials' }, { id: 'document', label: 'Documents' }, { id: 'note', label: 'Notes' }, { id: 'tip', label: 'Exam tips' }, { id: 'saved', label: 'Saved' }]
const LABELS = { document: 'PDF document', note: 'Study note', tip: 'Exam tip' }
export function LibraryPage() {
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const [materials, setMaterials] = useState<Material[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('all')
  const [course, setCourse] = useState('all')
  const [topic, setTopic] = useState('all')
  const [saved, setSaved] = useState(getSavedMaterials)
  const [selected, setSelected] = useState<Material | null>(null)
  const [downloading, setDownloading] = useState('')
  async function refresh() {
    setLoading(true); setError('')
    try { setMaterials(await listMaterials()) }
    catch (error) { setError(error instanceof Error ? error.message : 'Unable to load the library.') }
    finally { setLoading(false) }
  }
  useEffect(() => {
    void refresh()
    const update = () => { if (document.visibilityState === 'visible') void refresh() }
    const sync = (event: StorageEvent) => { if (event.key === 'topg_library_preview' || event.key === null) update() }
    window.addEventListener('storage', sync)
    document.addEventListener('visibilitychange', update)
    return () => { window.removeEventListener('storage', sync); document.removeEventListener('visibilitychange', update) }
  }, [])
  const available = materials.filter(m => canReadMaterial(m, user, settings))
  const courses = COURSES.filter(c => available.some(m => m.courseId === c.id))
  const selectedCourse = getCourseById(course)
  const topics = selectedCourse?.topics.filter(t => available.some(m => m.courseId === course && m.topicId === t.id)) ?? []
  const topicOrder = (id?: string) => topics.findIndex(t => t.id === id) + 1 || topics.length + 1
  const filtered = available.filter(m => (kind === 'all' || (kind === 'saved' ? saved.includes(m.id) : m.kind === kind)) &&
    (course === 'all' || (course === 'general' ? !m.courseId : m.courseId === course)) &&
    (topic === 'all' || m.topicId === topic) &&
    (m.title + ' ' + m.description + ' ' + (m.courseId ?? '')).toLowerCase().includes(query.trim().toLowerCase()))
  if (topics.length) filtered.sort((a, b) => topicOrder(a.topicId) - topicOrder(b.topicId) || a.title.localeCompare(b.title))
  const toggleSaved = (id: string) => {
    const next = saved.includes(id) ? saved.filter(x => x !== id) : [...saved, id]
    try { saveMaterialIds(next); setSaved(next); setError('') }
    catch { setError('Unable to save this item. Check your browser storage.') }
  }
  const download = async (material: Material) => {
    setDownloading(material.id); setError('')
    try { await downloadMaterial(material) }
    catch (error) { setError(error instanceof Error ? error.message : 'Download failed.') }
    finally { setDownloading('') }
  }
  const openMaterial = selected && available.find(m => m.id === selected.id)
  return <div className="page-enter space-y-7">
    <div className="page-heading"><div><span className="eyebrow">STUDY MATERIALS</span><h1>Library</h1><p>Course documents, revision notes, and practical exam guides.</p></div><span className="library-count"><BookOpen size={17} />{available.length} materials</span></div>
    <section className="library-intro"><div><span className="library-intro-icon"><GraduationCap size={28} strokeWidth={1.5} /></span><div><h2>Resources for your courses</h2><p>Published materials follow your registered level and semester.</p></div></div><span>Documents · Notes · Exam tips</span></section>
    {!!courses.length && <section aria-label="Course libraries" className="material-grid">{courses.map(item => <Link className="panel material-card" key={item.id} to={`/app/library/${item.id}`}><span className="material-type">{item.code}</span><h2>{item.name}</h2><span className="text-link">Open course reader <ArrowUpRight size={16} /></span></Link>)}</section>}
    <div className="material-toolbar"><div className="material-tabs" role="group" aria-label="Material type">{KINDS.map(item => <button key={item.id} aria-pressed={kind === item.id} onClick={() => setKind(item.id)} className={kind === item.id ? 'active' : ''}>{item.label}{item.id === 'saved' && <span>{available.filter(m => saved.includes(m.id)).length}</span>}</button>)}</div><div className="material-filters"><div className="library-search"><Search size={17} /><input aria-label="Search materials" placeholder="Search the library" value={query} onChange={e => setQuery(e.target.value)} />{query && <button onClick={() => setQuery('')} aria-label="Clear search"><X size={15} /></button>}</div><select aria-label="Filter materials by course" value={course} onChange={e => { setCourse(e.target.value); setTopic('all') }}><option value="all">All courses</option><option value="general">General guides</option>{courses.map(c => <option key={c.id} value={c.id}>{c.code}</option>)}</select>{topics.length > 0 && <select aria-label="Filter materials by topic" value={topic} onChange={e => setTopic(e.target.value)}><option value="all">All topics</option>{topics.map((t, i) => <option key={t.id} value={t.id}>{i + 1}. {t.name}</option>)}</select>}</div></div>
    {error && <div className="form-alert flex items-center justify-between gap-3" role="alert">{error}<button className="text-link" onClick={() => void refresh()}>Reload</button></div>}
    {loading ? <div className="panel empty-library" role="status">Loading materials...</div> : filtered.length ? <div className="material-grid">{filtered.map(material => {
      const Icon = material.kind === 'document' ? FileText : material.kind === 'tip' ? GraduationCap : BookOpen
      const materialCourse = material.courseId ? getCourseById(material.courseId) : undefined
      const materialTopic = materialCourse?.topics.find(t => t.id === material.topicId)
      const readerUrl = materialCourse && materialTopic && material.kind !== 'document' ? `/app/library/${materialCourse.id}?topic=${encodeURIComponent(materialTopic.id)}` : undefined
      return <article className="material-card panel" key={material.id}><div className="material-card-top"><span className={'material-icon ' + material.kind}><Icon size={23} strokeWidth={1.6} /></span><button className={'icon-button ' + (saved.includes(material.id) ? 'is-saved' : '')} aria-label={(saved.includes(material.id) ? 'Unsave ' : 'Save ') + material.title} aria-pressed={saved.includes(material.id)} onClick={() => toggleSaved(material.id)}><Bookmark size={18} fill={saved.includes(material.id) ? 'currentColor' : 'none'} /></button></div><span className="material-type">{LABELS[material.kind]} · {material.courseId ? getCourseById(material.courseId)?.code : 'General'}{materialTopic && ' · ' + materialTopic.name}</span><h2>{readerUrl ? <Link to={readerUrl}>{material.title}</Link> : <button onClick={() => setSelected(material)}>{material.title}</button>}</h2><p>{material.description}</p><div className="material-card-foot"><span>{material.kind === 'document' ? ((material.fileSize ?? 0) / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.ceil(material.body.split(/\s+/).length / 200)) + ' min read'}</span>{readerUrl ? <Link className="text-link" to={readerUrl}>Read <ArrowUpRight size={16} /></Link> : <button className="text-link" disabled={downloading === material.id} onClick={() => material.kind === 'document' ? void download(material) : setSelected(material)}>{downloading === material.id ? 'Downloading...' : material.kind === 'document' ? 'Download' : 'Read'}{material.kind === 'document' ? <Download size={15} /> : <ArrowUpRight size={16} />}</button>}</div></article>
    })}</div> : <div className="panel empty-library"><BookOpen size={32} /><h2>{query || course !== 'all' ? 'No matching materials' : kind === 'saved' ? 'No saved materials' : kind === 'document' ? 'No documents published yet' : kind === 'note' ? 'No notes published yet' : 'No materials available'}</h2><p>{kind === 'saved' ? 'Use the bookmark button on a material to save it here.' : query || course !== 'all' ? 'Try another search or clear your filters.' : 'Published resources for your courses will appear here.'}</p>{(query || course !== 'all') && <button className="text-link" onClick={() => { setQuery(''); setCourse('all'); setTopic('all') }}>Clear filters</button>}</div>}
    <Modal open={!!openMaterial} onClose={() => setSelected(null)} title={openMaterial?.title ?? 'Material'}>{openMaterial && <div className="material-reader"><p className="text-xs muted mb-5">{LABELS[openMaterial.kind]} · {openMaterial.courseId ? COURSES.find(c => c.id === openMaterial.courseId)?.code : 'General guide'}</p>{openMaterial.body.split('\n\n').filter(Boolean).map((paragraph, i) => <p key={i}>{paragraph}</p>)}{openMaterial.kind === 'document' && <><p>{openMaterial.description}</p><Button loading={downloading === openMaterial.id} onClick={() => void download(openMaterial)}><Download size={16} />Download PDF</Button></>}{error && <p role="alert" className="text-red-600">{error}</p>}</div>}</Modal>
  </div>
}
