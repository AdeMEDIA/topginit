import { userStorageKey, localDate, notifyProgressChanged } from './storage'
import { STORAGE_KEYS } from '@/lib/constants'

interface StreakData {
  current: number
  longest: number
  lastActive: string
  history: string[]
}

function today(): string {
  return localDate()
}

function yesterday(): string {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return localDate(d)
}

export function getStreak(): StreakData {
  try {
    const data = JSON.parse(localStorage.getItem(userStorageKey(STORAGE_KEYS.STREAK)) || 'null')
    if (!data || !Array.isArray(data.history)) return { current: 0, longest: 0, lastActive: '', history: [] }
    return { ...data, current: [today(), yesterday()].includes(data.lastActive) ? data.current : 0 }
  } catch {
    return { current: 0, longest: 0, lastActive: '', history: [] }
  }
}

export function recordActivity(): StreakData {
  const data = getStreak()
  const t = today()

  if (data.lastActive === t) return data

  const isConsecutive = data.lastActive === yesterday()
  const current = isConsecutive ? data.current + 1 : 1
  const longest = Math.max(current, data.longest)
  const history = [...new Set([...data.history, t])].slice(-365)

  const updated: StreakData = { current, longest, lastActive: t, history }
  localStorage.setItem(userStorageKey(STORAGE_KEYS.STREAK), JSON.stringify(updated))
  notifyProgressChanged()
  return updated
}
