import { supabase } from '@/lib/backend'
import type { User } from '@/types/user'
import { STORAGE_KEYS } from '@/lib/constants'
import { applyProgressBackup, canonical, exportProgressBackup, mergeProgressBackups, parseProgressBackup, type ProgressBackup } from './progressBackup'
import { idsFromBookmarkChanges, mergeBookmarkChanges, parseBookmarkChanges, readBookmarkChanges, type BookmarkChange } from './bookmarks'

export interface SyncSnapshot {
  format: 'topg-progress-sync'
  version: 1
  accountId: string
  progress: ProgressBackup
  bookmarks: BookmarkChange[]
}
export interface RemoteProgress {
  revision: number
  snapshot: SyncSnapshot
}
export interface ProgressRepository {
  load(accountId: string): Promise<RemoteProgress | null>
  compareAndSwap(accountId: string, expected: number, snapshot: SyncSnapshot): Promise<number | null>
}
export interface ProgressCache {
  active(accountId: string): boolean
  capture(accountId: string): SyncSnapshot
  apply(accountId: string, snapshot: SyncSnapshot): void
}
export class ProgressSyncUnavailable extends Error {}

export function parseSyncSnapshot(value: unknown, accountId: string): SyncSnapshot {
  const item = value as Record<string, unknown> | null
  if (!item || item.format !== 'topg-progress-sync' || item.version !== 1 || item.accountId !== accountId) {
    throw new Error('Unable to read the account progress snapshot.')
  }
  const progress = parseProgressBackup(item.progress)
  if (progress.accountId !== accountId) throw new Error('Progress belongs to another account.')
  const bookmarks = parseBookmarkChanges(item.bookmarks)
  if (canonical([...progress.savedMaterialIds].sort()) !== canonical(idsFromBookmarkChanges(bookmarks))) {
    throw new Error('Unable to read the account bookmark state.')
  }
  return { format: 'topg-progress-sync', version: 1, accountId, progress, bookmarks }
}
export function mergeSyncSnapshots(a: SyncSnapshot, b: SyncSnapshot): SyncSnapshot {
  if (a.accountId !== b.accountId) throw new Error('Progress belongs to another account.')
  const bookmarks = mergeBookmarkChanges(a.bookmarks, b.bookmarks)
  const progress = mergeProgressBackups(a.progress, b.progress)
  return { ...a, bookmarks, progress: { ...progress, savedMaterialIds: idsFromBookmarkChanges(bookmarks) } }
}
export function equalSyncContent(a: SyncSnapshot, b: SyncSnapshot) {
  const left = { ...a, progress: { ...a.progress, exportedAt: '' } }
  const right = { ...b, progress: { ...b.progress, exportedAt: '' } }
  return canonical(left) === canonical(right)
}

// Optimistic concurrency: every write is conditional on the revision read.
// If two devices write concurrently, the losing one merges the winner's
// immutable attempt IDs and retries rather than replacing the cloud history.
// Local progress is read again after every network round trip.
export async function reconcileProgress(accountId: string, repo: ProgressRepository, cache: ProgressCache): Promise<'synced' | 'pending' | 'cancelled'> {
  for (let retry = 0; retry < 6; retry++) {
    if (!cache.active(accountId)) return 'cancelled'
    const remote = await repo.load(accountId)
    if (!cache.active(accountId)) return 'cancelled'
    const local = cache.capture(accountId)
    const validated = remote ? parseSyncSnapshot(remote.snapshot, accountId) : null
    // Self-merge normalizes record ordering and calculates XP from unique items.
    const candidate = validated ? mergeSyncSnapshots(local, validated) : mergeSyncSnapshots(local, local)
    if (!validated || !equalSyncContent(candidate, validated)) {
      const revision = await repo.compareAndSwap(accountId, remote?.revision ?? 0, candidate)
      if (!cache.active(accountId)) return 'cancelled'
      if (revision === null) continue
    }
    // A student can finish another session or edit a bookmark during upload.
    // Re-read and merge those changes before writing the browser cache.
    const latest = cache.capture(accountId)
    const next = mergeSyncSnapshots(candidate, latest)
    if (!cache.active(accountId)) return 'cancelled'
    if (!equalSyncContent(next, latest)) cache.apply(accountId, next)
    if (equalSyncContent(next, candidate)) return 'synced'
    // A new local edit is already safe in the browser. Push it in another
    // conditional transaction, retaining the merged remote history.
  }
  return 'pending'
}
function localUser(accountId: string): User | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER) ?? 'null') as User | null
    return value?.id === accountId ? value : null
  } catch { return null }
}
export function browserProgressCache(onApplied: (accountId: string, patch: Partial<User>) => void): ProgressCache {
  return {
    active(id) { return !!localUser(id) },
    capture(accountId) {
      const user = localUser(accountId)
      if (!user) throw new Error('Sign in to sync progress.')
      const progress = exportProgressBackup(user)
      const bookmarks = readBookmarkChanges(accountId, progress.savedMaterialIds)
      return { format: 'topg-progress-sync', version: 1, accountId,
        progress: { ...progress, savedMaterialIds: idsFromBookmarkChanges(bookmarks) }, bookmarks }
    },
    apply(accountId, snapshot) {
      const user = localUser(accountId)
      if (!user || snapshot.accountId !== accountId) return
      const patch = applyProgressBackup(snapshot.progress, user, snapshot.bookmarks)
      onApplied(accountId, patch)
    },
  }
}
function syncError(error: { code?: string } | null): never {
  if (['PGRST205','PGRST202','42P01','42883'].includes(error?.code ?? '')) {
    throw new ProgressSyncUnavailable('Account sync is not ready yet. Your progress is safe in this browser.')
  }
  throw new Error('Could not sync study progress. Your local progress was not removed.')
}
async function ensureAccount(accountId: string) {
  if (!supabase) throw new ProgressSyncUnavailable('Account sync is unavailable.')
  const { data, error } = await supabase.auth.getSession()
  if (error || data.session?.user.id !== accountId) throw new Error('Sign in again to sync progress.')
  return supabase
}
export function createSupabaseProgressRepository(): ProgressRepository {
  // Memo is scoped to this controller/account, not kept across sign-out.
  // A revision-only poll avoids repeatedly downloading growing histories.
  let memo: RemoteProgress | null = null
  return {
    async load(accountId) {
      const backend = await ensureAccount(accountId)
      if (memo?.snapshot.accountId === accountId) {
        const { data, error } = await backend.from('student_progress_snapshots')
          .select('revision').eq('account_id', accountId).maybeSingle()
        if (error) syncError(error)
        if (!data) { memo = null; return null }
        if (Number(data.revision) === memo.revision) return memo
      }
      const { data, error } = await backend.from('student_progress_snapshots')
        .select('revision,snapshot').eq('account_id', accountId).maybeSingle()
      if (error) syncError(error)
      if (!data) { memo = null; return null }
      const revision = Number(data.revision)
      if (!Number.isSafeInteger(revision) || revision < 1) throw new Error('Unable to read the account progress version.')
      memo = { revision, snapshot: parseSyncSnapshot(data.snapshot, accountId) }
      return memo
    },
    async compareAndSwap(accountId, expected, snapshot) {
      if (snapshot.accountId !== accountId || snapshot.progress.accountId !== accountId) throw new Error('Progress belongs to another account.')
      const backend = await ensureAccount(accountId)
      const { data, error } = await backend.rpc('save_student_progress_snapshot', {
        p_expected_revision: expected, p_snapshot: snapshot,
      })
      if (error) syncError(error)
      if (data === null) { memo = null; return null }
      const revision = Number(data)
      if (!Number.isSafeInteger(revision) || revision !== expected + 1) throw new Error('Unable to verify the saved progress version.')
      memo = { revision, snapshot }
      return revision
    },
  }
}
// The controller is registered by the active app hook. Sign-out can give a
// pending upload a short opportunity to finish; failure never erases the cache.
let activeSync: { accountId: string; sync: () => Promise<void> } | null = null
export function registerProgressFlush(accountId: string, sync: () => Promise<void>) {
  const registration = { accountId, sync }
  activeSync = registration
  return () => { if (activeSync === registration) activeSync = null }
}
export async function flushProgressBeforeLogout(accountId: string) {
  if (!activeSync || activeSync.accountId !== accountId || typeof navigator === 'undefined' || navigator.onLine === false) return
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([activeSync.sync(), new Promise<void>(resolve => { timer = setTimeout(resolve, 2500) })])
  } catch { /* Still allow logout; account-bound progress remains in this browser. */ }
  finally { if (timer) clearTimeout(timer) }
}
