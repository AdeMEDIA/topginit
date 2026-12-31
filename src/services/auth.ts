import { supabase, localPreview, backendConfigurationError } from '@/lib/backend'
import type { User } from '@/types/user'
import { STORAGE_KEYS } from '@/lib/constants'
import { generateId } from '@/lib/utils'

export class AuthError extends Error {
  readonly code?: string
  constructor(message: string, code?: string) { super(message); this.name = 'AuthError'; this.code = code }
}

export function authErrorMessage(error: unknown, fallback: string): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
  switch (code) {
    case 'invalid_credentials': return 'Incorrect email or password.'
    case 'email_not_confirmed': return 'Confirm your email before logging in.'
    case 'over_email_send_rate_limit': return 'Too many emails have been requested. Please wait before requesting another link.'
    case 'over_request_rate_limit': return 'Too many requests. Please wait and try again.'
    case 'same_password': return 'Choose a different password from your current one.'
    case 'user_already_exists':
    case 'email_exists': return 'An account with this email already exists. Log in instead.'
    case 'email_address_invalid':
    case 'validation_failed': return 'Check your details and enter a valid email address.'
    case 'weak_password': return 'Choose a stronger password with at least 8 characters.'
    case 'email_address_not_authorized': return 'Registration emails are not available yet. Please contact the administrator.'
    case 'signup_disabled': return 'New registrations are currently closed.'
    case 'session_not_found':
    case 'session_expired':
    case 'refresh_token_not_found':
    case 'refresh_token_already_used': return 'Your session has expired. Please log in again.'
    case 'otp_expired': return 'This link has expired. Request a new link and try again.'
    case 'request_timeout': return 'The request timed out. Please try again.'
    case 'captcha_failed': return 'The security check failed. Please try again.'
  }
  if (error instanceof Error) {
    if (error.name === 'AuthSessionMissingError') return 'Your session has expired. Request a new reset link or log in again.'
    if (/fetch|network|offline/i.test(error.message)) return 'Unable to connect. Check your internet connection and try again.'
    // Show only intentional application messages; SDK/server details use the caller's fallback.
    if (error instanceof AuthError) return error.message
  }
  return fallback
}

function unavailableAccountService(action: string): AuthError {
  return new AuthError(backendConfigurationError || (localPreview ? action + ' is unavailable in local preview.' : 'Account services are not configured. Please contact the administrator.'))
}

function normalizedEmail(email: string): string { return email.trim().toLowerCase() }
function authRedirect(path: '/auth/signin' | '/auth/reset-password'): string { return window.location.origin + path }

interface StoredCredentials { email: string; passwordHash: string; userId: string; salt?: string }
const PROFILES = 'topg_profiles'
function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback } catch { return fallback }
}
function credentials(): StoredCredentials[] { const value = read<StoredCredentials[]>('topg_creds', []); return Array.isArray(value) ? value : [] }
function profiles(): Record<string, User> { return read<Record<string, User>>(PROFILES, {}) }
async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 210000, hash: 'SHA-256' }, key, 256)
  return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('')
}
function newProfile(id: string, name: string, email: string): User {
  return { id, name, email, faculty: '', department: '', level: '100', semester: '1st', xp: 0, coins: 0, streak: 0, lastActive: '', preferences: { theme: 'system', notifications: true }, onboardingComplete: false }
}
export function saveUser(user: User): void {
  const all = profiles()
  all[user.id] = user
  localStorage.setItem(PROFILES, JSON.stringify(all))
  localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user))
}
export function getStoredUser(): User | null {
  const user = read<User | null>(STORAGE_KEYS.USER, null)
  if (!user || typeof user.id !== 'string' || typeof user.name !== 'string') return null
  // Preserve the previously active profile and claim old unscoped progress once.
  const all = profiles()
  if (!all[user.id]) {
    all[user.id] = user
    localStorage.setItem(PROFILES, JSON.stringify(all))
    for (const key of [STORAGE_KEYS.RESULTS, STORAGE_KEYS.PROGRESS, STORAGE_KEYS.STREAK, STORAGE_KEYS.GAME_RESULTS, STORAGE_KEYS.DAILY_PLAYED, 'topg_saved_materials']) {
      const old = localStorage.getItem(key)
      if (old && !localStorage.getItem(key + ':' + user.id)) localStorage.setItem(key + ':' + user.id, old)
    }
  }
  return user
}
export async function signUp(email: string, password: string, name: string): Promise<User | null> {
  email = normalizedEmail(email)
  name = name.trim()
  if (!name || name.length < 2 || name.length > 100) throw new AuthError('Enter a name between 2 and 100 characters.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AuthError('Enter a valid email address.')
  if (password.length < 8) throw new AuthError('Use at least 8 characters for your password.')
  if (supabase) {
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: authRedirect('/auth/signin') } })
    if (error) throw new AuthError(authErrorMessage(error, 'Unable to create your account. Please try again.'), error.code)
    if (!data.session) return null
    const user = await loadCloudProfile(data.session.user.id, data.session.user.email ?? email)
    saveUser(user)
    return user
  }
  if (!localPreview) throw unavailableAccountService('Registration')
  getStoredUser()
  email = email.trim().toLowerCase()
  const creds = credentials()
  if (creds.some(c => c.email.toLowerCase() === email)) throw new AuthError('An account with this email already exists in this browser.')
  const user = newProfile(generateId(), name.trim(), email)
  const salt = crypto.randomUUID()
  const passwordHash = await hashPassword(password, salt)
  creds.push({ email, userId: user.id, passwordHash, salt })
  localStorage.setItem('topg_creds', JSON.stringify(creds))
  saveUser(user)
  return user
}
export async function signIn(email: string, password: string): Promise<User> {
  if (!normalizedEmail(email) || !password) throw new AuthError('Enter your email and password.')
  if (supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({ email: normalizedEmail(email), password })
    if (error) throw new AuthError(authErrorMessage(error, 'Unable to log in. Please try again.'), error.code)
    const user = await loadCloudProfile(data.user.id, data.user.email ?? email)
    saveUser(user)
    return user
  }
  if (!localPreview) throw unavailableAccountService('Login')
  getStoredUser()
  const creds = credentials()
  const match = creds.find(c => c.email.toLowerCase() === email.trim().toLowerCase())
  if (!match) throw new AuthError('Incorrect email or password. Use the browser where you created your account.')
  const candidate = match.salt ? await hashPassword(password, match.salt) : btoa(unescape(encodeURIComponent(password)))
  if (candidate !== match.passwordHash) throw new AuthError('Incorrect email or password.')
  const user = profiles()[match.userId]
  if (!user) throw new AuthError('This older account’s profile is no longer in this browser. Create a new account with another email.')
  if (!match.salt) {
    match.salt = crypto.randomUUID()
    match.passwordHash = await hashPassword(password, match.salt)
    localStorage.setItem('topg_creds', JSON.stringify(creds))
  }
  saveUser(user)
  return user
}
export async function resendConfirmation(email: string): Promise<void> {
  if (!supabase) throw unavailableAccountService('Email confirmation')
  const { error } = await supabase.auth.resend({ type: 'signup', email: normalizedEmail(email), options: { emailRedirectTo: authRedirect('/auth/signin') } })
  if (error) throw new AuthError(authErrorMessage(error, 'Unable to resend the confirmation email. Please try again.'), error.code)
}

export async function requestPasswordReset(email: string): Promise<void> {
  if (!supabase) throw unavailableAccountService('Email recovery')
  const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail(email), { redirectTo: authRedirect('/auth/reset-password') })
  if (error) throw new AuthError(authErrorMessage(error, 'Unable to send a reset link. Please try again.'), error.code)
}

export type PasswordRecoveryState = { status: 'ready' } | { status: 'invalid' | 'error'; message: string }
export const missingRecoveryMessage = 'This reset link is missing, expired, or has already been used. Request a new link and open it in this browser.'

export async function getPasswordRecoveryState(): Promise<PasswordRecoveryState> {
  if (!supabase) return { status: 'invalid', message: 'Password recovery is not available in this preview.' }
  try {
    // URL errors must take precedence over an unrelated session already in this browser.
    const initialized = await supabase.auth.initialize()
    if (initialized.error) {
      const retryable = initialized.error.name === 'AuthRetryableFetchError'
      return { status: retryable ? 'error' : 'invalid', message: retryable
        ? 'Unable to check your reset link. Check your connection and try again.'
        : 'This reset link has expired or has already been used. Request a new link.' }
    }
    const { data, error } = await supabase.auth.getSession()
    if (error) return { status: 'error', message: authErrorMessage(error, 'Unable to check your reset link. Please try again.') }
    return data.session ? { status: 'ready' } : { status: 'invalid', message: missingRecoveryMessage }
  } catch (error) {
    return { status: 'error', message: authErrorMessage(error, 'Unable to check your reset link. Please try again.') }
  }
}

export async function updatePassword(password: string): Promise<void> {
  if (!supabase) throw unavailableAccountService('Password recovery')
  if (password.length < 8) throw new AuthError('Use at least 8 characters for your password.')
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw new AuthError(authErrorMessage(error, 'Unable to update your password. Request another reset link and try again.'), error.name === 'AuthSessionMissingError' ? 'recovery_session_missing' : error.code)
}

export async function signOut(): Promise<void> {
  if (supabase) {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) throw new AuthError(authErrorMessage(error, 'Unable to log out. Please try again.'), error.code)
  }
  getStoredUser()
  localStorage.removeItem(STORAGE_KEYS.USER)
}
export function startGuestSession(): User {
  if (!localPreview) throw new AuthError('Guest access is available only in local preview.')
  getStoredUser()
  const user = profiles().guest ?? { ...newProfile('guest', 'Guest learner', ''), faculty: 'science', department: 'all', onboardingComplete: true }
  saveUser(user)
  return user
}

export async function getSessionUser(): Promise<User | null> {
  if (!supabase) {
    if (backendConfigurationError) throw unavailableAccountService('Login')
    return localPreview ? getStoredUser() : null
  }
  const { data, error } = await supabase.auth.getSession()
  if (error) throw new AuthError(authErrorMessage(error, 'Unable to restore your session. Please log in again.'), error.code)
  if (!data.session) return null
  // Reading a session must not overwrite a newer login/profile update before the store accepts it.
  return loadCloudProfile(data.session.user.id, data.session.user.email ?? '')
}
async function loadCloudProfile(id: string, email: string): Promise<User> {
  if (!supabase) throw new AuthError('The account service is not configured.')
  const [{ data, error }, admin] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', id).single(),
    supabase.rpc('is_admin'),
  ])
  if (error || !data || admin.error) throw new AuthError('Your profile could not be loaded. Please retry.')
  // Only claim pre-account-scoping cache if the stored active identity matches.
  // Never attach ambiguous legacy history to a different sign-in.
  try { if (read<User | null>(STORAGE_KEYS.USER, null)?.id === id) getStoredUser() } catch { /* keep legacy data if storage is unavailable */ }
  const cached = profiles()[id]
  const user: User = {
    ...newProfile(id, data.name, email),
    ...(cached ? { xp: cached.xp, coins: cached.coins, streak: cached.streak, achievements: cached.achievements, lastActive: cached.lastActive } : {}),
    faculty: data.faculty, department: data.department, level: data.level,
    onboardingComplete: data.onboarding_complete, role: admin.data === true ? 'admin' : 'student',
  }
  return user
}
export async function saveStudentDetails(user: User): Promise<void> {
  if (supabase) {
    const { error, data } = await supabase.from('profiles').update({
      name: user.name.trim(), faculty: user.faculty, department: user.department,
      level: user.level, onboarding_complete: user.onboardingComplete,
    }).eq('id', user.id).select('id').single()
    if (error || !data) throw new AuthError('Your profile could not be saved. Please retry.')
  } else if (!localPreview) throw new AuthError('The account service is not configured.')
  const current = getStoredUser()
  if (current?.id === user.id) {
    // An account sync may have updated progress while profile details were
    // being saved. Never replace current rewards with an older form snapshot.
    saveUser({ ...current, name: user.name, faculty: user.faculty, department: user.department,
      level: user.level, semester: user.semester, onboardingComplete: user.onboardingComplete })
  }
}
