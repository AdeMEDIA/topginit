import { z } from 'zod'
import { STORAGE_KEYS } from '@/lib/constants'
import { notifyProgressChanged } from './storage'

const bookmarkSchema = z.object({
  id: z.string().min(1).max(200),
  saved: z.boolean(),
  counter: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1),
})
const changesSchema = z.array(bookmarkSchema)
export type BookmarkChange = z.infer<typeof bookmarkSchema>
export const savedMaterialsKey = (accountId: string) => 'topg_saved_materials:' + accountId
export const materialChangesKey = (accountId: string) => 'topg_bookmark_changes:' + accountId

export function parseBookmarkChanges(value: unknown): BookmarkChange[] {
  const data = changesSchema.parse(value)
  return mergeBookmarkChanges([], data)
}
export function mergeBookmarkChanges(a: BookmarkChange[], b: BookmarkChange[]): BookmarkChange[] {
  const values = new Map<string, BookmarkChange>()
  for (const candidate of [...a, ...b]) {
    const old = values.get(candidate.id)
    // Lamport counters reflect causality between devices. For simultaneous
    // conflicting choices at the same logical counter, removal wins.
    if (!old || candidate.counter > old.counter ||
      (candidate.counter === old.counter && !candidate.saved && old.saved)) {
      values.set(candidate.id, candidate)
    }
  }
  return [...values.values()].sort((left,right) => left.id.localeCompare(right.id))
}
export function idsFromBookmarkChanges(changes: BookmarkChange[]) {
  return changes.filter(item => item.saved).map(item => item.id).sort()
}
export function readBookmarkChanges(accountId: string, savedIds: string[]): BookmarkChange[] {
  const raw = localStorage.getItem(materialChangesKey(accountId))
  const existing = raw ? parseBookmarkChanges(JSON.parse(raw)) : []
  // First-time migration: seed local legacy bookmarks with counter zero.
  // A synced explicit removal supersedes that older baseline.
  const known = new Set(existing.map(item => item.id))
  return mergeBookmarkChanges(existing, savedIds.filter(id => !known.has(id))
    .map(id => ({ id, saved: true, counter: 0 })))
}
export function changeBookmarkSelection(changes: BookmarkChange[], oldIds: string[], newIds: string[]) {
  const old = new Set(oldIds)
  const next = new Set(newIds)
  const known = new Map(changes.map(item => [item.id, item]))
  const edits: BookmarkChange[] = []
  for (const id of new Set([...old, ...next])) {
    const before = old.has(id), after = next.has(id)
    if (before === after) continue
    const counter = (known.get(id)?.counter ?? 0) + 1
    if (counter >= Number.MAX_SAFE_INTEGER) throw new Error('Unable to update this saved item.')
    edits.push({ id, saved: after, counter })
  }
  return mergeBookmarkChanges(changes, edits)
}
export function persistSavedMaterialIds(ids: string[]) {
  const profile = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER) ?? 'null')
  const id = typeof profile?.id === 'string' ? profile.id : 'anonymous'
  const savedKey = savedMaterialsKey(id), changeKey = materialChangesKey(id)
  const raw = localStorage.getItem(savedKey)
  const existing: string[] = raw ? JSON.parse(raw) : []
  const metadata = changeBookmarkSelection(readBookmarkChanges(id, existing), existing, ids)
  const oldMetadata = localStorage.getItem(changeKey)
  localStorage.setItem(changeKey, JSON.stringify(metadata))
  try { localStorage.setItem(savedKey, JSON.stringify(idsFromBookmarkChanges(metadata))) }
  catch (error) {
    if (oldMetadata === null) localStorage.removeItem(changeKey)
    else localStorage.setItem(changeKey, oldMetadata)
    throw error
  }
  notifyProgressChanged()
}
