import { saveStudentDetails } from '@/services/auth'
import { activeSemester, canAccessAdministration } from '@/services/access'
import { useAcademicStore } from '@/stores/academicStore'
import { backendConfigured, localPreview } from '@/lib/backend'
import { useRef, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { LogOut, Pencil, Moon, Sun, Flame, Star, Download, Upload, Check } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { AchievementsSection } from './AchievementsSection'
import { useAuthStore } from '@/stores/authStore'
import { useProgressSyncStore } from '@/stores/progressSyncStore'
import { useThemeStore } from '@/stores/themeStore'
import { FACULTIES } from '@/data/faculties'
import { getResults } from '@/services/db'
import { exportProgressBackup, importProgressBackup } from '@/services/progressBackup'
import { getStreak } from '@/services/streak'
import type { User } from '@/types/user'

export function ProfilePage() {
  const { user, logout, updateUser } = useAuthStore()
  const sync = useProgressSyncStore()
  const { settings } = useAcademicStore()
  const [saving, setSaving] = useState(false)
  const { resolved, toggle } = useThemeStore()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({ name: user?.name ?? '', faculty: user?.faculty ?? '', department: user?.department ?? '', level: user?.level ?? '100', semester: user?.semester ?? '2nd' })
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importStatus, setImportStatus] = useState('')
  const [importError, setImportError] = useState('')
  const importFile = useRef<HTMLInputElement>(null)
  if (!user) return null
  const faculty = FACULTIES.find(f => f.id === user.faculty)
  const dept = faculty?.departments.find(d => d.id === user.department)
  const editFaculty = FACULTIES.find(f => f.id === draft.faculty)
  const streak = getStreak()
  const edit = () => { setDraft({ name: user.name, faculty: user.faculty, department: user.department, level: user.level, semester: user.semester }); setError(''); setEditing(true) }
  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (draft.name.trim().length < 2) { setError('Enter a name with at least 2 characters.'); return }
    if (!editFaculty || !editFaculty.departments.some(d => d.id === draft.department)) { setError('Select your faculty and department.'); return }
    setSaving(true)
    try { const patch = { ...draft, name: draft.name.trim() }; await saveStudentDetails({ ...user, ...patch }); if (useAuthStore.getState().user?.id === user.id) updateUser(patch); setEditing(false); setSaved(true) } catch (error) { setError(error instanceof Error ? error.message : 'Unable to save changes.') } finally { setSaving(false) }
  }
  const exportProgress = () => {
    setImportError(''); setImportStatus('')
    try {
    const blob = new Blob([JSON.stringify(exportProgressBackup(user), null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a'); link.href = url; link.download = 'topg-progress-' + new Date().toISOString().slice(0, 10) + '.json'; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch { setImportError('Unable to read your local progress backup. Existing data was not changed.') }
  }
  const importProgress = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setImporting(true); setImportStatus(''); setImportError('')
    try {
      const result = await importProgressBackup(file, user)
      if (useAuthStore.getState().user?.id === user.id) updateUser(result.patch)
      setImportStatus(`Backup merged: ${result.sessionsAdded} new study sessions, ${result.gamesAdded} game results and ${result.savedAdded} saved items. Existing progress retained.`)
    } catch (cause) { setImportError(cause instanceof Error ? cause.message : 'Unable to import this backup.') }
    finally { setImporting(false) }
  }
  const selectClass = 'w-full mt-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-3 text-sm'
  return <div className="page-enter space-y-6 max-w-4xl"><div className="page-heading"><div><h1>Profile & settings</h1><p>Manage your student details and preferences.</p></div></div>
    {saved && <p role="status" className="text-sm text-primary-500 flex gap-2 items-center"><Check size={16} />Profile updated.</p>}
    <section className="panel p-6 sm:p-8"><div className="profile-summary"><Avatar name={user.name} size="xl" /><div className="profile-summary-details"><h2 className="font-display text-xl font-semibold">{user.name}</h2><p className="text-sm muted mt-1 break-all">{user.email || 'Guest profile · Saved in this browser'}</p><p className="text-xs muted mt-3">{user.level} level · {dept?.name ?? 'General studies'} · {activeSemester(settings, user.level)} semester</p></div><Button variant="outline" onClick={edit}><Pencil size={15} />Edit profile</Button></div></section>
    <div className="profile-stats">{[{ Icon: Star, label: 'Experience', value: user.xp + ' XP' }, { Icon: Flame, label: 'Study streak', value: streak.current + ' days' }, { Icon: Check, label: 'Sessions', value: getResults().length }].map(({Icon, label, value}) => <div className="stat-card" key={label}><div className="stat-top"><span>{label}</span><Icon size={16} /></div><strong>{value}</strong></div>)}</div>
    <section className="panel divide-y divide-slate-100 dark:divide-slate-700"><button onClick={toggle} className="w-full flex items-center gap-4 p-6 text-left">{resolved === 'dark' ? <Sun size={20} /> : <Moon size={20} />}<div className="flex-1"><h3 className="text-sm font-semibold">Appearance</h3><p className="text-xs muted mt-1">{resolved === 'dark' ? 'Dark mode is on. Switch to light.' : 'Light mode is on. Switch to dark.'}</p></div><span className="text-xs text-primary-500">Switch</span></button><button className="w-full flex items-center gap-4 p-6 text-left" onClick={exportProgress}><Download size={20} /><div><h3 className="text-sm font-semibold">Export your progress</h3><p className="text-xs muted mt-1">Download your study history and saved items as a backup.</p></div></button><button className="w-full flex items-center gap-4 p-6 text-left" disabled={importing} onClick={() => importFile.current?.click()}><Upload size={20} /><div><h3 className="text-sm font-semibold">{importing ? 'Importing backup...' : 'Import progress backup'}</h3><p className="text-xs muted mt-1">Merge a backup from this same account without replacing existing history.</p></div></button><input ref={importFile} type="file" accept=".json,application/json" hidden onChange={importProgress} />{importStatus && <p className="p-4 text-sm" role="status">{importStatus}</p>}{importError && <p className="form-alert m-3" role="alert">{importError}</p>}</section>
    <div className="flex flex-wrap gap-5"><Link className="text-link" to="/app/leaderboard">Personal bests →</Link>{canAccessAdministration(user, backendConfigured) && <Link className="text-link" to="/app/admin">Administration →</Link>}</div>
    <AchievementsSection earnedIds={user.achievements ?? []} />
    <div className="panel p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold text-sm">Account storage</h3>{backendConfigured && <span className="text-xs font-medium" role="status">{sync.accountId !== user.id || sync.status === 'syncing' ? 'Syncing...' : sync.status === 'synced' ? 'Synced' : sync.status === 'pending' ? 'Waiting to sync' : sync.status === 'unavailable' ? 'Sync not available yet' : sync.status === 'error' ? 'Sync needs attention' : 'Waiting to sync'}</span>}</div>
      <p className="muted text-xs leading-relaxed mt-2">{localPreview ? 'This preview stores your account and progress in this browser only.' : sync.accountId === user.id && sync.status === 'synced' ? 'Your study history, XP, streaks, games and saved materials sync securely to your account. This browser keeps a local copy.' : sync.status === 'unavailable' ? 'Account progress sync is not available yet. Your progress is still stored on this device. You can transfer it with a JSON backup.' : sync.status === 'error' ? 'We could not sync your study progress yet. Your local history was not removed. Try again or export a backup before clearing browser data.' : 'Your progress is saved locally while it waits to sync with your account. Keep your browser data until the sync completes.'}</p>
      {sync.accountId === user.id && sync.lastSynced && <p className="muted text-xs mt-2">Last successful sync: {new Date(sync.lastSynced).toLocaleString()}</p>}
      {backendConfigured && <Button variant="outline" className="mt-3" disabled={sync.status === 'syncing'} onClick={() => void sync.syncNow()}>Sync now</Button>}
      <p className="muted text-xs mt-3">You can also export a private backup or merge one from this same account.</p>
      {user.id === 'guest' && <Link className="text-link mt-4" to="/auth/signup">Create a separate student account</Link>}
    </div>
    <Button variant="outline" onClick={async () => { await logout(); navigate('/auth/signin', { replace: true }) }}><LogOut size={16} /> Sign out</Button>
    <Modal open={editing} onClose={() => setEditing(false)} title="Edit profile"><form onSubmit={save} className="space-y-4">{error && <p className="form-alert" role="alert">{error}</p>}<Input label="Full name" autoComplete="name" value={draft.name} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} required minLength={2} /><label className="block text-sm">Faculty<select required className={selectClass} value={draft.faculty} onChange={e => setDraft(d => ({ ...d, faculty: e.target.value, department: '' }))}><option value="">Choose your faculty</option>{FACULTIES.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label><label className="block text-sm">Department<select required className={selectClass} value={draft.department} onChange={e => setDraft(d => ({ ...d, department: e.target.value }))}><option value="">Choose your department</option>{editFaculty?.departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label><div className="grid grid-cols-2 gap-3"><label className="text-sm">Level<select className={selectClass} value={draft.level} onChange={e => setDraft(d => ({ ...d, level: e.target.value as User['level'] }))}>{['100','200','300','400','500'].map(l => <option key={l} value={l}>{l} level</option>)}</select></label><div className="text-sm">Semester<p className="muted mt-3">{activeSemester(settings, user.level)} semester</p><p className="text-xs muted mt-1">Set by administrator</p></div></div><Button type="submit" loading={saving} fullWidth>Save changes</Button></form></Modal>
  </div>
}
