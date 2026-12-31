import { create } from 'zustand'

export type ProgressSyncStatus = 'local' | 'syncing' | 'synced' | 'pending' | 'error' | 'unavailable'
interface SyncState {
  accountId: string | null
  status: ProgressSyncStatus
  lastSynced: string | null
  revision: number
  syncNow: () => Promise<void>
}
export const useProgressSyncStore = create<SyncState>(() => ({
  accountId: null, status: 'local', lastSynced: null, revision: 0, syncNow: async () => {},
}))
