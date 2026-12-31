import { STORAGE_KEYS } from '@/lib/constants'
import { create } from 'zustand'
import type { User } from '@/types/user'
import { getSessionUser, saveUser, signOut as authSignOut } from '@/services/auth'
import { notifyProgressChanged } from '@/services/storage'
import { flushProgressBeforeLogout } from '@/services/progressSync'

interface AuthState {
  user: User | null
  isLoaded: boolean
  error: string
  setUser: (user: User | null) => void
  updateUser: (patch: Partial<User>) => void
  applySyncedProgress: (accountId: string, patch: Partial<User>) => void
  logout: () => Promise<void>
  init: () => Promise<void>
}

let initialization = 0
export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isLoaded: false,
  error: '',

  async init() {
    const current = ++initialization
    try {
      const user = await getSessionUser()
      if (current !== initialization) return
      if (user) saveUser(user)
      else localStorage.removeItem(STORAGE_KEYS.USER)
      set({ user, isLoaded: true, error: '' })
    }
    catch (error) { if (current === initialization) set({ user: null, isLoaded: true, error: error instanceof Error ? error.message : 'Unable to load your account.' }) }
  },

  setUser(user) {
    if (user) saveUser(user)
    else localStorage.removeItem(STORAGE_KEYS.USER)
    ++initialization
    set({ user, isLoaded: true, error: '' })
  },

  updateUser(patch) {
    const current = get().user
    if (!current) return
    const updated = { ...current, ...patch }
    saveUser(updated)
    ++initialization
    set({ user: updated, isLoaded: true, error: '' })
    if (['xp','coins','streak','lastActive','achievements'].some(key => Object.prototype.hasOwnProperty.call(patch,key))) notifyProgressChanged()
  },

  applySyncedProgress(accountId, patch) {
    const current = get().user
    if (!current || current.id !== accountId) return
    ++initialization
    const { xp, coins, streak, lastActive, achievements } = patch
    set({ user: { ...current, xp: xp ?? current.xp, coins: coins ?? current.coins, streak: streak ?? current.streak, lastActive: lastActive ?? current.lastActive, achievements: achievements ?? current.achievements } })
  },

  async logout() {
    const accountId = get().user?.id
    if (accountId) await flushProgressBeforeLogout(accountId)
    if (accountId && get().user?.id !== accountId) return
    ++initialization
    await authSignOut()
    ++initialization
    localStorage.removeItem(STORAGE_KEYS.USER)
    set({ user: null, isLoaded: true, error: '' })
  },
}))
