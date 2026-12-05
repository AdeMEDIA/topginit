import { STORAGE_KEYS } from '@/lib/constants'
import { create } from 'zustand'
import type { User } from '@/types/user'
import { getSessionUser, saveUser, signOut as authSignOut } from '@/services/auth'

interface AuthState {
  user: User | null
  isLoaded: boolean
  error: string
  setUser: (user: User | null) => void
  updateUser: (patch: Partial<User>) => void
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
  },

  async logout() {
    ++initialization
    await authSignOut()
    ++initialization
    localStorage.removeItem(STORAGE_KEYS.USER)
    set({ user: null, isLoaded: true, error: '' })
  },
}))
