import { z } from 'zod'
import { STORAGE_KEYS } from '@/lib/constants'
import { checkAchievements } from '@/data/achievements'
import type { ExamResult } from '@/types/exam'
import type { GameResult } from '@/types/game'
import type { User } from '@/types/user'
import { localDate, notifyProgressChanged, notifyProgressCacheUpdated } from './storage'
import { changeBookmarkSelection, idsFromBookmarkChanges, materialChangesKey, readBookmarkChanges, type BookmarkChange } from './bookmarks'

const identifier = z.string().min(1).max(200).refine(value => !['__proto__', 'prototype', 'constructor'].includes(value))
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const timestamp = z.string().min(1).refine(value => Number.isFinite(Date.parse(value)))
const optionalTimestamp = z.union([timestamp, z.literal('')])
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const time = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
})
const optionalDate = z.union([date, z.literal('')])
const question = z.object({
  format: z.enum(['true-false', 'multiple-choice']).optional(),
  topicId: identifier.optional(),
  question: z.string(),
  options: z.array(z.string()).min(2).max(4),
  answer: z.string().regex(/^[A-D]$/),
  explanation: z.string().optional(),
})
const result = z.object({
  id: identifier, courseId: identifier, courseCode: z.string(), courseName: z.string(),
  topicIds: z.array(identifier), score: z.number().min(0).max(100), correct: count, total: count,
  timeTaken: count, mode: z.enum(['exam', 'practice']), questions: z.array(question).optional(),
  answers: z.record(z.string().regex(/^\d+$/), z.string().regex(/^[A-D]$/)), createdAt: timestamp,
}).refine(value => value.correct <= value.total && (!value.questions || value.questions.length === value.total))
const gameResult = z.object({
  id: identifier, gameId: z.enum(['millionaire', 'daily', 'timeattack']),
  score: count, details: z.string(), createdAt: timestamp, activityDate: date.optional(),
})
const streakSchema = z.object({
  current: count, longest: count, lastActive: optionalDate, history: z.array(date),
})
const progressEntry = z.object({ completed: count, correct: count, total: count, lastAttempt: optionalTimestamp })
  .refine(value => value.correct <= value.total)
const progressSchema = z.record(identifier, z.record(identifier, progressEntry))
const totals = z.object({
  xp: count, coins: count, achievements: z.array(identifier), lastActive: optionalTimestamp,
  legacyXp: count.optional(), legacyCoins: count.optional(),
})
const backupSchema = z.object({
  format: z.literal('topg-progress'), version: z.literal(1), accountId: identifier,
  exportedAt: timestamp, sessions: z.array(result), games: z.array(gameResult),
  streak: streakSchema, savedMaterialIds: z.array(identifier), dailyPlayed: date.nullable(),
  topicProgress: progressSchema, rewards: totals,
})
type BackupData = z.infer<typeof backupSchema>
// Keep the original exam snapshots so result review and weak-topic metrics work after restore.
export type ProgressBackup = Omit<BackupData, 'sessions' | 'games'> & { sessions: ExamResult[]; games: GameResult[] }

const LEGACY = z.object({
  exportedAt: timestamp,
  profile: z.object({ id: identifier, xp: count.default(0), coins: count.default(0),
    achievements: z.array(identifier).default([]), lastActive: optionalTimestamp.default('') }),
  sessions: z.array(result), games: z.array(gameResult), streak: streakSchema,
})
const EMPTY_STREAK = { current: 0, longest: 0, lastActive: '', history: [] }
const keyFor = (name: string, id: string) => name + ':' + id
function read<T>(key: string, fallback: T): T {
  const raw = localStorage.getItem(key)
  return raw === null ? fallback : JSON.parse(raw)
}
function assertActiveAccount(id: string) {
  let active: User | null
  try { active = read<User | null>(STORAGE_KEYS.USER, null) } catch { active = null }
  if (!active || active.id !== id) throw new Error('Sign in to the account you want to back up, then try again.')
}

export function exportProgressBackup(user: User): ProgressBackup {
  assertActiveAccount(user.id)
  const active = read(STORAGE_KEYS.USER, user)
  const key = (name: string) => keyFor(name, user.id)
  // Export only progress, no credentials, profile details, or role/permissions.
  const backup = backupSchema.parse({
    format: 'topg-progress', version: 1, accountId: user.id, exportedAt: new Date().toISOString(),
    sessions: read(key(STORAGE_KEYS.RESULTS), []),
    games: read(key(STORAGE_KEYS.GAME_RESULTS), []),
    streak: read(key(STORAGE_KEYS.STREAK), EMPTY_STREAK),
    savedMaterialIds: read(key('topg_saved_materials'), []),
    dailyPlayed: readDaily(key(STORAGE_KEYS.DAILY_PLAYED)),
    topicProgress: read(key(STORAGE_KEYS.PROGRESS), {}),
    rewards: {
      xp: active.xp ?? 0, coins: active.coins ?? 0, achievements: active.achievements ?? [],
      lastActive: active.lastActive ?? '',
    },
  })
  const storedBaseline = read<{ legacyXp: number; legacyCoins: number } | null>(key('topg_reward_baseline'), null)
  const baseline = storedBaseline ? z.object({ legacyXp: count, legacyCoins: count }).parse(storedBaseline) : legacyRemainder(backup)
  return { ...backup, rewards: { ...backup.rewards, ...baseline } }
}
function readDaily(key: string) {
  return localStorage.getItem(key)
}

export function parseProgressBackup(value: unknown): ProgressBackup {
  const modern = backupSchema.safeParse(value)
  if (modern.success) return modern.data
  const legacy = LEGACY.safeParse(value)
  if (legacy.success) {
    const { profile, games, exportedAt, sessions, streak } = legacy.data
    return { format: 'topg-progress', version: 1, accountId: profile.id, exportedAt,
      sessions, games, streak, savedMaterialIds: [], dailyPlayed: latestDailyDate(games),
      topicProgress: {}, rewards: { xp: profile.xp, coins: profile.coins,
        achievements: profile.achievements, lastActive: profile.lastActive },
    }
  }
  throw new Error('Invalid TopG progress backup. Choose a JSON file exported from TopG.')
}
function latestDailyDate(games: GameResult[]) {
  return games.filter(game => game.gameId === 'daily').map(game => (game.activityDate ?? localDate(new Date(game.createdAt)))).sort().at(-1) ?? null
}

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.entries(value)
    .filter(([,v]) => v !== undefined).sort(([a],[b]) => a.localeCompare(b))
    .map(([k,v]) => JSON.stringify(k) + ':' + canonical(v)).join(',') + '}'
  return JSON.stringify(value)
}
function mergeAttempts<T extends { id: string; createdAt: string; questions?: unknown }>(local: T[], incoming: T[]): T[] {
  const merged = new Map<string, T>()
  for (const candidate of [...local, ...incoming]) {
    const existing = merged.get(candidate.id)
    if (!existing) { merged.set(candidate.id, candidate); continue }
    // Same ID is one recorded attempt. Never overwrite a contradictory result.
    const { questions: oldQuestions, ...oldFields } = existing
    const { questions: newQuestions, ...newFields } = candidate
    if (canonical(oldFields) !== canonical(newFields) || (oldQuestions && newQuestions && canonical(oldQuestions) !== canonical(newQuestions))) {
      throw new Error('This backup contains a conflicting session ID. No progress was changed.')
    }
    if (!oldQuestions && newQuestions) merged.set(candidate.id, candidate)
  }
  return [...merged.values()].sort((a,b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
}
function attemptRewards(sessions: ExamResult[], games: GameResult[], dedupeDaily = true) {
  const sums = sessions.reduce((out, exam) => ({ xp: out.xp + exam.correct * 10 + 50, coins: out.coins + 5 }), { xp: 0, coins: 0 })
  const daily = new Map<string, number>()
  // Historical daily challenge eligibility is per calendar day, not per random result ID.
  for (const game of games) {
    if (game.gameId === 'daily') {
      const day = (game.activityDate ?? localDate(new Date(game.createdAt)))
      if (dedupeDaily) daily.set(day, Math.max(daily.get(day) ?? 0, game.score))
      else { sums.xp += 100 + game.score * 10; sums.coins += 20 }
    } else if (game.gameId === 'millionaire') {
      sums.xp += Math.floor(game.score / 1000); sums.coins += Math.floor(game.score / 10000)
    } else if (game.gameId === 'timeattack') {
      sums.xp += game.score * 5; sums.coins += game.score
    }
  }
  for (const score of daily.values()) { sums.xp += 100 + score * 10; sums.coins += 20 }
  return sums
}
function legacyRemainder(backup: ProgressBackup) {
  // Older browsers stored only a lifetime cached total. Preserve any amount
  // beyond the gross known attempts, but never treat duplicate daily awards
  // as unexplained legacy XP. Once migrated, persist this baseline explicitly.
  const gross = attemptRewards(backup.sessions, backup.games, false)
  return {
    legacyXp: backup.rewards.legacyXp ?? Math.max(0, backup.rewards.xp - gross.xp),
    legacyCoins: backup.rewards.legacyCoins ?? Math.max(0, backup.rewards.coins - gross.coins),
  }
}
function mergeStreak(a: BackupData['streak'], b: BackupData['streak'], today = localDate()): BackupData['streak'] {
  const history = [...new Set([...a.history, ...b.history, a.lastActive, b.lastActive].filter(Boolean))].sort()
  let run = 0, longest = Math.max(a.longest, b.longest), previous = 0
  for (const day of history) {
    if (day > today) break
    const time = Date.parse(day + 'T00:00:00Z')
    run = time - previous === 86400000 ? run + 1 : 1
    longest = Math.max(longest, run); previous = time
  }
  for (const source of [a, b]) {
    if (!source.lastActive || !source.current) continue
    const days = (previous - Date.parse(source.lastActive + 'T00:00:00Z')) / 86400000
    if (days >= 0 && days < run) run = Math.max(run, source.current + days)
  }
  longest = Math.max(longest, run)
  const active = previous && Date.parse(today + 'T00:00:00Z') - previous <= 86400000
  return { history: history.slice(-365), current: active ? run : 0, longest, lastActive: history.filter(day => day <= today).at(-1) ?? '' }
}
function mergeTopicProgress(a: BackupData['topicProgress'], b: BackupData['topicProgress']) {
  // Old aggregate-only counters have no unique event IDs. Use the most complete
  // record per topic (not sum overlapping snapshots); analytics use session history.
  const combined = structuredClone(a)
  for (const [courseId, topics] of Object.entries(b)) {
    combined[courseId] ??= {}
    for (const [topicId, entry] of Object.entries(topics)) {
      const old = combined[courseId][topicId]
      if (!old || entry.completed > old.completed ||
        (entry.completed === old.completed && (entry.total > old.total ||
          (entry.total === old.total && (entry.lastAttempt > old.lastAttempt || (entry.lastAttempt === old.lastAttempt && entry.correct > old.correct)))))) combined[courseId][topicId] = entry
    }
  }
  return combined
}
export function mergeProgressBackups(local: ProgressBackup, incoming: ProgressBackup): ProgressBackup {
  if (local.accountId !== incoming.accountId) throw new Error('This backup belongs to another account. Sign in to that account to import it.')
  const sessions = mergeAttempts(local.sessions, incoming.sessions)
  const games = mergeAttempts(local.games, incoming.games)
  const mergedRewards = attemptRewards(sessions, games)
  const leftLegacy = legacyRemainder(local)
  const rightLegacy = legacyRemainder(incoming)
  // Never add overlapping cached lifetime totals, and award each unique
  // recorded attempt only once. Retain the largest known legacy baseline.
  const legacyXp = Math.max(leftLegacy.legacyXp, rightLegacy.legacyXp)
  const legacyCoins = Math.max(leftLegacy.legacyCoins, rightLegacy.legacyCoins)
  const xp = mergedRewards.xp + legacyXp
  const coins = mergedRewards.coins + legacyCoins
  const streak = mergeStreak(local.streak, incoming.streak)
  const achievements = [...new Set([...local.rewards.achievements, ...incoming.rewards.achievements])]
  achievements.push(...checkAchievements({ results: sessions, gameResults: games, streak: streak.longest, xp }, achievements))
  const lastActive = [local.rewards.lastActive, incoming.rewards.lastActive,
    ...sessions.map(item => item.createdAt), ...games.map(item => item.createdAt)].sort().at(-1) ?? ''
  const dailyPlayed = [local.dailyPlayed, incoming.dailyPlayed, latestDailyDate(games)].filter(Boolean).sort().at(-1) ?? null
  return backupSchema.parse({ ...local, exportedAt: new Date().toISOString(), sessions, games, streak,
    savedMaterialIds: [...new Set([...local.savedMaterialIds, ...incoming.savedMaterialIds])].sort(),
    dailyPlayed, topicProgress: mergeTopicProgress(local.topicProgress, incoming.topicProgress),
    rewards: { xp, coins, legacyXp, legacyCoins, lastActive, achievements: achievements.sort() },
  })
}
export async function importProgressBackup(file: File, user: User): Promise<{
  patch: Partial<User>; sessionsAdded: number; gamesAdded: number; savedAdded: number
}> {
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error('Choose a TopG JSON backup under 20 MB.')
  let value: unknown
  try { value = JSON.parse(await file.text()) } catch { throw new Error('This file is not valid JSON.') }
  const incoming = parseProgressBackup(value)
  assertActiveAccount(user.id)
  if (incoming.accountId !== user.id) throw new Error('This backup belongs to another account. Sign in to that account to import it.')
  // Read the current account cache after awaiting the file to avoid overwriting
  // attempts that completed while the file picker was open.
  const active = read<User>(STORAGE_KEYS.USER, user)
  let local: ProgressBackup
  try { local = exportProgressBackup(active) }
  catch { throw new Error('Existing progress could not be read. No data was changed.') }
  const combined = mergeProgressBackups(local, incoming)
  const patch = applyProgressBackup(combined, active)
  notifyProgressChanged()
  return {
    patch, sessionsAdded: combined.sessions.length - new Set(local.sessions.map(item => item.id)).size,
    gamesAdded: combined.games.length - new Set(local.games.map(item => item.id)).size,
    savedAdded: combined.savedMaterialIds.length - new Set(local.savedMaterialIds).size,
  }
}

// Apply a validated merged snapshot atomically to the current account's cache.
// No account permissions, academic details or credentials are accepted from it.
export function applyProgressBackup(combined: ProgressBackup, user: User, syncedBookmarks?: BookmarkChange[]): Partial<User> {
  assertActiveAccount(user.id)
  if (combined.accountId !== user.id) throw new Error('Progress belongs to another account.')
  const active = read<User>(STORAGE_KEYS.USER, user)
  const oldIds = read<string[]>(keyFor('topg_saved_materials', user.id), [])
  const bookmarkChanges = syncedBookmarks ?? changeBookmarkSelection(
    readBookmarkChanges(user.id, oldIds), oldIds, combined.savedMaterialIds)
  const key = (name: string) => keyFor(name, user.id)
  const writes: [string, string | null][] = [
    [key(STORAGE_KEYS.RESULTS), JSON.stringify(combined.sessions)],
    [key(STORAGE_KEYS.GAME_RESULTS), JSON.stringify(combined.games)],
    [key(STORAGE_KEYS.STREAK), JSON.stringify(combined.streak)],
    [key(STORAGE_KEYS.DAILY_PLAYED), combined.dailyPlayed],
    [key(STORAGE_KEYS.PROGRESS), JSON.stringify(combined.topicProgress)],
    [key('topg_saved_materials'), JSON.stringify(idsFromBookmarkChanges(bookmarkChanges))],
    [materialChangesKey(user.id), JSON.stringify(bookmarkChanges)],
    [key('topg_reward_baseline'), JSON.stringify(legacyRemainder(combined))],
  ]
  const patch: Partial<User> = { xp: combined.rewards.xp, coins: combined.rewards.coins,
    streak: combined.streak.current, achievements: combined.rewards.achievements, lastActive: combined.rewards.lastActive }
  // Persist rewards as part of the same backup restore. Profile authorization,
  // preferences, email and role always come from the active local profile.
  const profiles = read<Record<string, User>>('topg_profiles', {})
  const updated = { ...active, ...patch }
  writes.push(['topg_profiles', JSON.stringify({ ...profiles, [active.id]: updated })], [STORAGE_KEYS.USER, JSON.stringify(updated)])
  const original = writes.map(([storageKey]) => [storageKey, localStorage.getItem(storageKey)] as const)
  const written: string[] = []
  try {
    for (const [storageKey, data] of writes) {
      if (localStorage.getItem(storageKey) === data) continue
      if (data === null) localStorage.removeItem(storageKey)
      else localStorage.setItem(storageKey, data)
      written.push(storageKey)
    }
  } catch {
    // Restore only keys we changed, removing newly created keys first to free space.
    for (const storageKey of written.reverse()) {
      const data = original.find(([k]) => k === storageKey)?.[1]
      try { if (data == null) localStorage.removeItem(storageKey); else localStorage.setItem(storageKey, data) } catch { /* do not discard untouched data */ }
    }
    throw new Error('This browser does not have enough storage to import the backup. Keep your backup file and try again after freeing space.')
  }
  notifyProgressCacheUpdated()
  return patch
}
