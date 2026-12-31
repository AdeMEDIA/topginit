import { useEffect } from 'react'
import { supabase } from '@/lib/backend'
import { STORAGE_KEYS } from '@/lib/constants'
import { useAuthStore } from '@/stores/authStore'
import { useProgressSyncStore, type ProgressSyncStatus } from '@/stores/progressSyncStore'
import { LOCAL_PROGRESS_CHANGED, PROGRESS_CACHE_UPDATED } from '@/services/storage'
import { browserProgressCache, reconcileProgress, registerProgressFlush, createSupabaseProgressRepository, ProgressSyncUnavailable } from '@/services/progressSync'

export function useProgressSync() {
  const accountId = useAuthStore(state => state.user?.id ?? null)
  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let running: Promise<void> | null = null
    let rerun = false
    const remote = !!supabase && !!accountId && accountId !== 'guest'
    const active = () => !stopped && useAuthStore.getState().user?.id === accountId
    const setStatus = (status: ProgressSyncStatus, synced = false) => {
      if (active()) useProgressSyncStore.setState(state => ({ status,
        lastSynced: synced ? new Date().toISOString() : state.lastSynced }))
    }
    const repo = createSupabaseProgressRepository()
    const cache = browserProgressCache((id, patch) => {
      if (active()) useAuthStore.getState().applySyncedProgress(id, patch)
    })
    const originalActive = cache.active
    cache.active = id => active() && originalActive(id)
    const schedule = (delay = 700) => {
      if (!remote || !active()) return
      if (timer) clearTimeout(timer)
      if (navigator.onLine === false) { setStatus('pending'); return }
      if (running) { rerun = true; return }
      setStatus('pending')
      timer = setTimeout(() => { void syncNow() }, delay)
    }
    async function syncNow() {
      if (!remote || !active() || !accountId) return
      if (timer) clearTimeout(timer)
      if (navigator.onLine === false) { setStatus('pending'); return }
      if (running) { rerun = true; return running }
      setStatus('syncing')
      running = (async () => {
        try {
          const outcome = await reconcileProgress(accountId, repo, cache)
          if (outcome === 'synced') setStatus('synced', true)
          else if (outcome === 'pending') { setStatus('pending'); rerun = true }
        } catch (error) {
          setStatus(error instanceof ProgressSyncUnavailable ? 'unavailable' : navigator.onLine === false ? 'pending' : 'error')
        }
      })().finally(() => {
        running = null
        if (rerun && active()) { rerun = false; schedule(900) }
      })
      return running
    }
    useProgressSyncStore.setState(state => ({
      accountId, status: remote ? 'pending' : 'local', lastSynced: null, syncNow,
      revision: state.revision + 1,
    }))
    const refreshUI = () => {
      if (!stopped) useProgressSyncStore.setState(state => ({ revision: state.revision + 1 }))
    }
    const changed = () => { refreshUI(); schedule() }
    const storageChanged = (event: StorageEvent) => {
      if (!accountId) return
      const key = event.key
      if (key === null || key === STORAGE_KEYS.USER ||
        [STORAGE_KEYS.RESULTS, STORAGE_KEYS.PROGRESS, STORAGE_KEYS.STREAK, STORAGE_KEYS.GAME_RESULTS, STORAGE_KEYS.DAILY_PLAYED,
          'topg_saved_materials','topg_bookmark_changes','topg_reward_baseline'].some(prefix => key === prefix + ':' + accountId)) changed()
    }
    const visible = () => { if (document.visibilityState === 'visible') void syncNow() }
    const offline = () => { if (remote) setStatus('pending') }
    const online = () => { void syncNow() }
    window.addEventListener(LOCAL_PROGRESS_CHANGED, changed)
    window.addEventListener(PROGRESS_CACHE_UPDATED, refreshUI)
    window.addEventListener('storage', storageChanged)
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    window.addEventListener('focus', visible)
    document.addEventListener('visibilitychange', visible)
    const interval = setInterval(visible, 30000)
    const unregister = remote && accountId ? registerProgressFlush(accountId, syncNow) : () => {}
    if (remote) void syncNow()
    return () => {
      stopped = true; unregister()
      if (timer) clearTimeout(timer)
      clearInterval(interval)
      window.removeEventListener(LOCAL_PROGRESS_CHANGED, changed)
      window.removeEventListener(PROGRESS_CACHE_UPDATED, refreshUI)
      window.removeEventListener('storage', storageChanged)
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offline)
      window.removeEventListener('focus', visible)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [accountId])
}
