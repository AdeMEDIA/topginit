import { STORAGE_KEYS } from '@/lib/constants'
export function userStorageKey(key: string): string {
  try { const user = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER) || 'null'); return key + ':' + (user?.id ?? 'anonymous') }
  catch { return key + ':anonymous' }
}
export function localDate(date = new Date()): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

export const READING_PROGRESS_NAMESPACE = 'topg-library-reading-v1'
export const LOCAL_PROGRESS_CHANGED = 'topg-local-progress-changed'
export const PROGRESS_CACHE_UPDATED = 'topg-progress-cache-updated'
export function notifyProgressChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(LOCAL_PROGRESS_CHANGED))
}
export function notifyProgressCacheUpdated() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PROGRESS_CACHE_UPDATED))
}
