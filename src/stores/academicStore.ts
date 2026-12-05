import { create } from 'zustand'
import { DEFAULT_ACADEMIC, type AcademicSettings } from '@/types/academic'
import { readAcademic, saveAcademic } from '@/services/academic'
interface AcademicState {
  settings: AcademicSettings
  ready: boolean
  error: string
  refresh: () => Promise<void>
  save: (settings: AcademicSettings) => Promise<void>
}
let request = 0
export const useAcademicStore = create<AcademicState>((set) => ({
  settings: DEFAULT_ACADEMIC, ready: false, error: '',
  async refresh() {
    const version = ++request
    try { const settings = await readAcademic(); if (version === request) set(state => ({ settings: JSON.stringify(state.settings) === JSON.stringify(settings) ? state.settings : settings, ready: true, error: '' })) }
    catch (error) { if (version === request) set({ ready: false, error: error instanceof Error ? error.message : 'Unable to load semester settings.' }) }
  },
  async save(value) {
    ++request
    const settings = await saveAcademic(value)
    set({ settings, ready: true, error: '' })
  },
}))
