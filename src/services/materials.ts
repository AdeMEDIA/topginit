import { supabase, localPreview } from '@/lib/backend'
import { STUDY_GUIDES } from '@/data/materials'
import { COURSES } from '@/data/courses'
import { isEnrolled, activeSemester } from './access'
import { userStorageKey } from './storage'
import { persistSavedMaterialIds } from './bookmarks'
import type { Material, MaterialDraft } from '@/types/material'
import type { User } from '@/types/user'
import type { AcademicSettings } from '@/types/academic'

const KEY = 'topg_library_preview'
export const MAX_DOCUMENT_SIZE = 20 * 1024 * 1024
export function canReadMaterial(material: Material, user: User | null, settings: AcademicSettings) {
  if (!material.published) return false
  if (!material.courseId) return true
  const course = COURSES.find(c => c.id === material.courseId)
  return Boolean(course && isEnrolled(course, user) && (course.semester === '1st' || activeSemester(settings, user?.level) === '2nd'))
}
function fromRow(row: Record<string, unknown>): Material {
  return { id: String(row.id), title: String(row.title), description: String(row.description), kind: row.kind as Material['kind'], courseId: row.course_id as string | null, topicId: typeof row.topic_id === 'string' ? row.topic_id : undefined, body: String(row.body), filePath: row.file_path as string | null, fileName: row.file_name as string | null, fileSize: row.file_size as number | null, published: Boolean(row.published), updatedAt: String(row.updated_at) }
}
function previewMaterials(): Material[] {
  try { const data = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(data) ? data : [] } catch { return [] }
}
export async function listMaterials(manage = false, courseId?: string): Promise<Material[]> {
  if (supabase) {
    let query = supabase.from('materials').select('*').order('updated_at', { ascending: false })
    if (!manage) query = query.eq('published', true)
    if (courseId) query = query.eq('course_id', courseId)
    const { data, error } = await query
    if (error) throw new Error('The library could not be loaded. Please retry.')
    return [...(data ?? []).map(fromRow), ...(manage || courseId ? [] : STUDY_GUIDES)]
  }
  const preview = localPreview ? previewMaterials() : []
  if (courseId) return preview.filter(item => item.courseId === courseId)
  return [...preview, ...(manage ? [] : STUDY_GUIDES)]
}
export interface StudyFigure { id: string; caption: string; src: string }

export async function listTopicFigures(courseId: string, topicId: string, offset: number): Promise<{ items: StudyFigure[]; hasMore: boolean }> {
  const limit = 8
  // Local preview uses simulated figures only; hosted figures stay behind Supabase RLS.
  if (!supabase) {
    if (!localPreview) return { items: [], hasMore: false }
    try {
      const data: unknown = JSON.parse(localStorage.getItem('topg_library_figures_preview') || '[]')
      if (!Array.isArray(data)) return { items: [], hasMore: false }
      const matching = data.filter(row => row && row.courseId === courseId && row.topicId === topicId && typeof row.id === 'string' && typeof row.caption === 'string' && typeof row.src === 'string' && /^data:image\/(?:png|jpeg|webp);base64,/.test(row.src))
      return { items: matching.slice(offset, offset + limit).map(({ id, caption, src }) => ({ id, caption, src })), hasMore: matching.length > offset + limit }
    } catch { return { items: [], hasMore: false } }
  }
  const { data, error } = await supabase.from('course_figures').select('id,caption,image_base64').eq('course_id', courseId).eq('topic_id', topicId).order('position').order('id').range(offset, offset + limit)
  if (error?.code === 'PGRST205') return { items: [], hasMore: false }
  if (error) throw new Error('The figures could not be loaded.')
  return { items: (data ?? []).slice(0, limit).map(row => ({ id: String(row.id), caption: String(row.caption), src: `data:image/jpeg;base64,${row.image_base64}` })), hasMore: (data ?? []).length > limit }
}
export function validateMaterial(draft: MaterialDraft, file?: File) {
  if (draft.title.trim().length < 3 || draft.title.trim().length > 120) throw new Error('Use a title between 3 and 120 characters.')
  if (draft.description.length > 240) throw new Error('Keep the description under 240 characters.')
  if (!['document', 'note', 'tip'].includes(draft.kind)) throw new Error('Select a material type.')
  if (draft.courseId && !COURSES.some(c => c.id === draft.courseId)) throw new Error('Select a valid course.')
  if (draft.kind === 'document') {
    if (!file || !file.name.toLowerCase().endsWith('.pdf') || (file.type && file.type !== 'application/pdf')) throw new Error('Choose a PDF document.')
    if (!file.size || file.size > MAX_DOCUMENT_SIZE) throw new Error('PDF documents must be between 1 byte and 20 MB.')
  } else if (draft.body.trim().length < 20 || draft.body.length > 50000) throw new Error('Notes and tips must contain between 20 and 50,000 characters.')
}
async function fileStore(mode: IDBTransactionMode, key: string, file?: File): Promise<Blob | undefined> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('topg-library-preview', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('files')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('Document storage is unavailable in this browser.'))
  })
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('files', mode)
    const store = transaction.objectStore('files')
    const request = file ? store.put(file, key) : store.get(key)
    transaction.oncomplete = () => { database.close(); resolve(request.result as Blob | undefined) }
    transaction.onerror = () => { database.close(); reject(new Error('The document could not be stored. Check available browser storage.')) }
    transaction.onabort = transaction.onerror
  })
}
export async function publishMaterial(draft: MaterialDraft, file?: File) {
  validateMaterial(draft, file)
  if (file && draft.kind === 'document' && new TextDecoder().decode(await file.slice(0, 5).arrayBuffer()) !== '%PDF-') throw new Error('This file is not a valid PDF document.')
  const id = crypto.randomUUID()
  const document = draft.kind === 'document' ? file : undefined
  const filePath = document ? id + '/document.pdf' : null
  const material: Material = { ...draft, title: draft.title.trim(), description: draft.description.trim(), body: draft.body.trim(), id, filePath, fileName: document?.name ?? null, fileSize: document?.size ?? null, published: true, updatedAt: new Date().toISOString() }
  if (supabase) {
    if (document && filePath) {
      const { error } = await supabase.storage.from('materials').upload(filePath, document, { contentType: 'application/pdf', upsert: false })
      if (error) throw new Error('The document could not be uploaded. Check your admin permissions and try again.')
    }
    const { error } = await supabase.from('materials').insert({ id, title: material.title, description: material.description, kind: material.kind, course_id: material.courseId, body: material.body, file_path: filePath, file_name: material.fileName, file_size: material.fileSize, published: true })
    if (error) {
      if (filePath) await supabase.storage.from('materials').remove([filePath])
      throw new Error('The material could not be published. Please retry.')
    }
  } else if (localPreview) {
    if (document && filePath) await fileStore('readwrite', filePath, document)
    localStorage.setItem(KEY, JSON.stringify([material, ...previewMaterials()]))
  } else throw new Error('The publishing service is not configured.')
}
export async function setMaterialPublished(id: string, published: boolean) {
  if (supabase) {
    const { error, data } = await supabase.from('materials').update({ published, updated_at: new Date().toISOString() }).eq('id', id).select('id').single()
    if (error || !data) throw new Error('The material could not be updated.')
  } else if (localPreview) localStorage.setItem(KEY, JSON.stringify(previewMaterials().map(m => m.id === id ? { ...m, published, updatedAt: new Date().toISOString() } : m)))
  else throw new Error('The publishing service is not configured.')
}
export async function downloadMaterial(material: Material) {
  if (!material.filePath) throw new Error('No document is attached.')
  let blob: Blob | undefined
  if (supabase) {
    const { data, error } = await supabase.storage.from('materials').download(material.filePath)
    if (error) throw new Error('The document is unavailable or your access has changed.')
    blob = data
  } else if (localPreview) blob = await fileStore('readonly', material.filePath)
  if (!blob) throw new Error('This document is no longer available in this browser.')
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url; link.download = material.fileName ?? 'study-material.pdf'; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function getSavedMaterials(): string[] {
  try { const data = JSON.parse(localStorage.getItem(userStorageKey('topg_saved_materials')) || '[]'); return Array.isArray(data) ? data : [] } catch { return [] }
}
export function saveMaterialIds(ids: string[]) { persistSavedMaterialIds(ids) }
