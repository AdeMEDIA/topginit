import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Bookmark, BookOpen, Download, FileText, GraduationCap, ChevronRight, Bone, FlaskConical, HeartPulse, Microscope, ChartNoAxesCombined, Atom, Binary, Leaf, Calculator, LibraryBig, TestTube2 } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import { useProgressSyncStore } from '@/stores/progressSyncStore'
import { useAcademicStore } from '@/stores/academicStore'
import { getCourseById } from '@/data/courses'
import { canReadMaterial, downloadMaterial, getSavedMaterials, listMaterials, saveMaterialIds } from '@/services/materials'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import type { Material } from '@/types/material'
import { matchingExcerpt, materialReaderUrl, textMatches, type LibraryCategory } from './libraryCatalogue'

const CATEGORY_ICONS = { anatomy: Bone, biochemistry: FlaskConical, physiology: HeartPulse, microbiology: Microscope, 'medical-laboratory-science': TestTube2, biostatistics: ChartNoAxesCombined, 'general-studies': GraduationCap, biology: Leaf, chemistry: FlaskConical, physics: Atom, mathematics: Calculator, computing: Binary, 'other-subjects': LibraryBig }
export function CategoryIcon({ category }: { category: LibraryCategory }) {
  const Icon = CATEGORY_ICONS[category.id]
  return <span className={'library-subject-icon tone-' + category.tone} aria-hidden="true"><Icon size={25} strokeWidth={1.7} /></span>
}
export function LibraryBreadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  return <nav className="library-breadcrumb" aria-label="Library breadcrumb"><Link to="/app/library">Library</Link>{items.map((item, index) => <span key={index}><ChevronRight size={14} aria-hidden="true" />{item.href ? <Link to={item.href}>{item.label}</Link> : <span aria-current="page">{item.label}</span>}</span>)}</nav>
}
export function useLibraryMaterials(courseId?: string, enabled = true) {
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const [data, setData] = useState<Material[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision(current => current + 1), [])
  useEffect(() => {
    if (!enabled) { setData([]); setLoading(false); setError(''); return }
    let active = true
    setLoading(true); setError(''); setData([])
    listMaterials(false, courseId).then(items => { if (active) setData(items) })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'The library could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [courseId, enabled, revision, user?.id])
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    const onStorage = (event: StorageEvent) => { if (event.key === 'topg_library_preview' || event.key === null) onVisible() }
    document.addEventListener('visibilitychange', onVisible); window.addEventListener('storage', onStorage)
    return () => { document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('storage', onStorage) }
  }, [refresh])
  return { materials: enabled ? data.filter(material => canReadMaterial(material, user, settings) && (!courseId || material.courseId === courseId)) : [], loading, error, refresh }
}
export function useLibrarySaved() {
  const accountId = useAuthStore(state => state.user?.id)
  const progressRevision = useProgressSyncStore(state => state.revision)
  const [saved, setSaved] = useState(getSavedMaterials)
  useEffect(() => setSaved(getSavedMaterials()), [accountId, progressRevision])
  const [saveError, setSaveError] = useState('')
  function toggleSaved(id: string) {
    const current = getSavedMaterials()
    const next = current.includes(id) ? current.filter(value => value !== id) : [...current, id]
    try { saveMaterialIds(next); setSaved(next); setSaveError('') } catch { setSaveError('Unable to save this item. Check your browser storage.') }
  }
  return { saved, toggleSaved, saveError }
}
export function SaveMaterialButton({ material, saved, onToggle }: { material: Material; saved: readonly string[]; onToggle: (id: string) => void }) {
  const isSaved = saved.includes(material.id)
  return <button type="button" className={'icon-button ' + (isSaved ? 'is-saved' : '')} aria-label={(isSaved ? 'Unsave ' : 'Save ') + material.title} aria-pressed={isSaved} onClick={() => onToggle(material.id)}><Bookmark size={19} fill={isSaved ? 'currentColor' : 'none'} /></button>
}
export function HighlightedText({ text, query = '' }: { text: string; query?: string }) {
  return <>{textMatches(text, query).map((part, index) => part.match ? <mark className="library-search-match" key={index}>{part.text}</mark> : part.text)}</>
}
const LABELS = { document: 'PDF document', note: 'Study note', tip: 'Exam tip' }
export function MaterialCards({ materials, saved, onToggle, query = "" }: { materials: Material[]; saved: readonly string[]; onToggle: (id: string) => void; query?: string }) {
  const [selected, setSelected] = useState<string | null>(null)
  const [downloading, setDownloading] = useState('')
  const [error, setError] = useState('')
  const open = materials.find(material => material.id === selected)
  const download = async (material: Material) => {
    setDownloading(material.id); setError('')
    try { await downloadMaterial(material) } catch (cause) { setError(cause instanceof Error ? cause.message : 'Download failed.') }
    finally { setDownloading('') }
  }
  return <>{error && <p className="form-alert" role="alert">{error}</p>}<div className="material-grid library-material-grid">{materials.map(material => {
    const Icon = material.kind === 'document' ? FileText : material.kind === 'tip' ? GraduationCap : BookOpen
    const course = material.courseId ? getCourseById(material.courseId) : undefined
    const topic = course?.topics.find(item => item.id === material.topicId)
    const readerUrl = materialReaderUrl(material, course, query)
    const excerpt = matchingExcerpt(material, query)
    return <article className="panel material-card" key={material.id}>
      <div className="material-card-top"><span className={'material-icon ' + material.kind}><Icon size={22} strokeWidth={1.7} /></span><SaveMaterialButton material={material} saved={saved} onToggle={onToggle} /></div>
      <span className="material-type">{LABELS[material.kind]} · {course?.code ?? 'General'}{topic ? ' · ' + topic.name : ''}</span>
      <h2>{readerUrl ? <Link to={readerUrl}><HighlightedText text={material.title} query={query} /></Link> : <button onClick={() => setSelected(material.id)}><HighlightedText text={material.title} query={query} /></button>}</h2>
      <p><HighlightedText text={material.description} query={query} /></p>{excerpt && <p className="library-search-excerpt"><HighlightedText text={excerpt} query={query} /></p>}<div className="material-card-foot"><span>{material.kind === 'document' ? `${((material.fileSize ?? 0) / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.ceil(material.body.split(/\s+/).length / 200))} min read`}</span>
        {readerUrl ? <Link className="text-link" to={readerUrl}>Read <ArrowUpRight size={16} /></Link> : <button className="text-link" disabled={downloading === material.id} onClick={() => material.kind === 'document' ? void download(material) : setSelected(material.id)}>{downloading === material.id ? 'Downloading…' : material.kind === 'document' ? 'Download' : 'Read'}{material.kind === 'document' ? <Download size={15} /> : <ArrowUpRight size={16} />}</button>}
      </div></article>
  })}</div><Modal open={!!open} onClose={() => setSelected(null)} title={open?.title ?? 'Material'}>{open && <div className="material-reader"><p className="text-xs muted mb-5">{LABELS[open.kind]} · {open.courseId ? getCourseById(open.courseId)?.code : 'General guide'}</p>{open.body.split(/\n\s*\n/).filter(Boolean).map((paragraph, index) => <p key={index}><HighlightedText text={paragraph} query={query} /></p>)}{open.kind === 'document' && <><p>{open.description}</p><Button loading={downloading === open.id} onClick={() => void download(open)}><Download size={16} /> Download PDF</Button></>}</div>}</Modal></>
}
