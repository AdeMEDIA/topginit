import { STORAGE_KEYS } from '@/lib/constants'
export function userStorageKey(key: string): string {
  try { const user = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER) || 'null'); return key + ':' + (user?.id ?? 'anonymous') }
  catch { return key + ':anonymous' }
}
export function localDate(date = new Date()): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
