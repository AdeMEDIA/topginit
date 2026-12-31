import { useCallback, useMemo } from 'react'
import { STORAGE_KEYS } from '@/lib/constants'
import { getCourseById } from '@/data/courses'
import { useAuthStore } from '@/stores/authStore'
import { useProgressSyncStore } from '@/stores/progressSyncStore'
import { notifyProgressChanged, READING_PROGRESS_NAMESPACE } from './storage'
export { READING_PROGRESS_NAMESPACE } from './storage'

// Reading state is an explicitly namespaced part of the existing synced
// topicProgress map. The deployed snapshot schema and older clients preserve
// these records using the same deterministic monotonic merge; no migration is
// needed, and they are never included in exam-topic accuracy statistics.

type StoredEntry = { completed: number; correct: number; total: number; lastAttempt: string }
type StoredProgress = Record<string, Record<string, StoredEntry>>
export interface ReadingLocation { courseId: string; topicId: string; layer: string }
export interface ReadingState {
  lastRead?: ReadingLocation
  completedTopics: Record<string, boolean>
  readTopics: Record<string, boolean>
}
type ReadingRecord = { kind: 'open' | 'complete'; courseId: string; topicId: string; layer?: string }
export const readingTopicKey = (courseId: string, topicId: string) => courseId + ':' + topicId
const recordKey = (kind: ReadingRecord['kind'], courseId: string, topicId: string, layer?: string) =>
  JSON.stringify([kind, courseId, topicId, ...(layer ? [layer] : [])])
const storageKey = (accountId: string) => STORAGE_KEYS.PROGRESS + ':' + accountId

function activeAccountId(): string | undefined {
  try {
    const profile = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER) ?? 'null')
    return typeof profile?.id === 'string' ? profile.id : undefined
  } catch { return undefined }
}
function readStore(accountId: string): StoredProgress {
  const raw = localStorage.getItem(storageKey(accountId))
  if (!raw) return {}
  const value = JSON.parse(raw)
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Saved study progress could not be read.')
  return value
}
function parseKey(key: string): ReadingRecord | undefined {
  try {
    const item = JSON.parse(key)
    if (!Array.isArray(item) || !['open','complete'].includes(item[0]) ||
      typeof item[1] !== 'string' || typeof item[2] !== 'string') return
    if (item[0] === 'open' && typeof item[3] !== 'string') return
    return { kind: item[0], courseId: item[1], topicId: item[2], layer: item[3] }
  } catch { return }
}
function validTopic(courseId: string, topicId: string) {
  return !!getCourseById(courseId)?.topics.some(topic => topic.id === topicId)
}
function validEntry(entry: StoredEntry) {
  return Number.isSafeInteger(entry?.completed) && entry.completed >= 0 &&
    typeof entry.lastAttempt === 'string' && Number.isFinite(Date.parse(entry.lastAttempt))
}
export function readingStateFromProgress(progress: StoredProgress): ReadingState {
  const state: ReadingState = { completedTopics: {}, readTopics: {} }
  let latest: { record: ReadingLocation; counter: number; time: string; key: string } | undefined
  for (const [key, entry] of Object.entries(progress[READING_PROGRESS_NAMESPACE] ?? {})) {
    const record = parseKey(key)
    if (!record || !validEntry(entry) || !validTopic(record.courseId, record.topicId)) continue
    const topicKey = readingTopicKey(record.courseId, record.topicId)
    if (record.kind === 'complete') {
      state.completedTopics[topicKey] = entry.correct === 1
      if (entry.correct === 1) state.readTopics[topicKey] = true
      continue
    }
    state.readTopics[topicKey] = true
    if (!latest || entry.lastAttempt > latest.time ||
      (entry.lastAttempt === latest.time && (entry.completed > latest.counter || (entry.completed === latest.counter && key > latest.key)))) {
      latest = { record: { courseId: record.courseId, topicId: record.topicId, layer: record.layer! }, counter: entry.completed, time: entry.lastAttempt, key }
    }
  }
  state.lastRead = latest?.record
  return state
}
export function getLibraryReadingProgress(accountId?: string): ReadingState {
  if (!accountId || accountId !== activeAccountId()) return { completedTopics: {}, readTopics: {} }
  try { return readingStateFromProgress(readStore(accountId)) }
  catch { return { completedTopics: {}, readTopics: {} } }
}
export function libraryResumeUrl(location: ReadingLocation) {
  const base = '/app/library/' + encodeURIComponent(location.courseId) + '/' + encodeURIComponent(location.topicId)
  if (location.layer.startsWith('material-')) return base + '#material-' + encodeURIComponent(location.layer.slice('material-'.length))
  return base + '?layer=' + encodeURIComponent(location.layer)
}
function updateReading(accountId: string, kind: ReadingRecord['kind'], courseId: string, topicId: string, value: string | boolean) {
  if (accountId !== activeAccountId()) throw new Error('Sign in to update reading progress.')
  if (!validTopic(courseId, topicId)) throw new Error('This reading topic is not available.')
  const layer = kind === 'open' ? String(value) : undefined
  if (kind === 'open' && (!layer || !(['quick','core','deep'].includes(layer) || /^material-[A-Za-z0-9_-]{1,100}$/.test(layer)))) throw new Error('This reading section is not available.')
  const progress = readStore(accountId)
  const reading = progress[READING_PROGRESS_NAMESPACE] ?? {}
  if (kind === 'open') {
    const recent = readingStateFromProgress(progress).lastRead
    if (recent && recent.courseId === courseId && recent.topicId === topicId && recent.layer === layer) return
  }
  const key = recordKey(kind, courseId, topicId, layer)
  const old = reading[key]
  if (kind === 'complete' && (old?.correct === 1) === value) return
  // Open events share a logical sequence for reliable resume across topics;
  // completion is a per-topic revision so marking reviewed can also be undone.
  const counter = kind === 'open' ? Math.max(0, ...Object.entries(reading).filter(([id,entry]) => parseKey(id)?.kind === 'open' && validEntry(entry)).map(([,entry]) => entry.completed)) : (old?.completed ?? 0)
  if (!Number.isSafeInteger(counter) || counter >= Number.MAX_SAFE_INTEGER) throw new Error('Reading progress could not be updated.')
  const lastLocalTime = kind === 'open' ? Math.max(0, ...Object.entries(reading).filter(([id,entry]) => parseKey(id)?.kind === 'open' && validEntry(entry)).map(([,entry]) => Date.parse(entry.lastAttempt))) : Date.parse(old?.lastAttempt ?? '') || 0
  const touchedAt = new Date(Math.max(Date.now(), lastLocalTime+1)).toISOString()
  progress[READING_PROGRESS_NAMESPACE] = { ...reading, [key]: {
    completed: counter + 1, correct: kind === 'complete' && value === true ? 1 : 0,
    total: kind === 'complete' ? 1 : 0, lastAttempt: touchedAt,
  } }
  localStorage.setItem(storageKey(accountId), JSON.stringify(progress))
  notifyProgressChanged()
}
export const openLibraryTopic = (accountId: string, courseId: string, topicId: string, layer: string) =>
  updateReading(accountId, 'open', courseId, topicId, layer)
export const setLibraryTopicComplete = (accountId: string, courseId: string, topicId: string, complete: boolean) =>
  updateReading(accountId, 'complete', courseId, topicId, complete)

export function useLibraryReadingProgress() {
  const accountId = useAuthStore(state => state.user?.id)
  const revision = useProgressSyncStore(state => state.revision)
  const state = useMemo(() => getLibraryReadingProgress(accountId), [accountId, revision])
  const openTopic = useCallback((courseId: string, topicId: string, layer: string) => {
    if (accountId) openLibraryTopic(accountId, courseId, topicId, layer)
  }, [accountId])
  const setTopicComplete = useCallback((courseId: string, topicId: string, complete: boolean) => {
    if (accountId) setLibraryTopicComplete(accountId, courseId, topicId, complete)
  }, [accountId])
  const markRead = useCallback((courseId: string, topicId: string, materialId?: string) => openTopic(courseId, topicId, materialId ? 'material-' + materialId : 'core'), [openTopic])
  const markCompleted = useCallback((courseId: string, topicId: string, complete = true) => setTopicComplete(courseId, topicId, complete), [setTopicComplete])
  const isCompleted = (courseId: string, topicId: string) => state.completedTopics[readingTopicKey(courseId, topicId)] === true
  return { ...state, openTopic, setTopicComplete, setResume: openTopic, markRead, markCompleted, isCompleted }
}
