import test, { after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const memory = new Map()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: key => memory.delete(key),
  clear: () => memory.clear(),
} })
const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, appType: 'custom',
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  define: {
    'import.meta.env.VITE_SUPABASE_URL': '""',
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '""',
    'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
  },
  server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true },
})
after(() => server.close())
const auth = await server.ssrLoadModule('/src/services/auth.ts')
const { useAuthStore } = await server.ssrLoadModule('/src/stores/authStore.ts')
const { nextAccountPath, accountPath } = await server.ssrLoadModule('/src/lib/authRouting.ts')
const { studentDetailsSchema, signInSchema } = await server.ssrLoadModule('/src/features/auth/validation.ts')
beforeEach(() => {
  memory.clear()
  useAuthStore.setState({ user: null, isLoaded: false, error: '' })
})

test('a pending session read cannot overwrite a newer login', async () => {
  const guest = auth.startGuestSession()
  const pending = useAuthStore.getState().init()
  useAuthStore.getState().setUser({ ...guest, id: 'registered', name: 'Student', email: 'student@example.com' })
  await pending
  assert.equal(useAuthStore.getState().user.id, 'registered')
  assert.equal(auth.getStoredUser().id, 'registered')
  assert.equal(useAuthStore.getState().isLoaded, true)
})

test('a pending session read cannot undo completed profile setup', async () => {
  const guest = auth.startGuestSession()
  useAuthStore.getState().setUser({ ...guest, onboardingComplete: false })
  const pending = useAuthStore.getState().init()
  useAuthStore.getState().updateUser({ onboardingComplete: true, department: 'mls' })
  await pending
  assert.equal(useAuthStore.getState().user.onboardingComplete, true)
  assert.equal(auth.getStoredUser().department, 'mls')
})

test('logout clears the active session while preserving the account profile', async () => {
  const guest = auth.startGuestSession()
  useAuthStore.getState().setUser(guest)
  const pending = useAuthStore.getState().init()
  await useAuthStore.getState().logout()
  await pending
  assert.equal(useAuthStore.getState().user, null)
  assert.equal(memory.has('topg_user'), false)
  assert.ok(JSON.parse(memory.get('topg_profiles')).guest)
})

test('login restores app destinations but rejects external and auth redirects', () => {
  assert.equal(nextAccountPath('?next=' + encodeURIComponent('/app/library?kind=note#saved')), '/app/library?kind=note#saved')
  assert.equal(accountPath('/onboarding', '/app/library'), '/onboarding?next=%2Fapp%2Flibrary')
  for (const next of ['https://example.com', '//example.com', '/auth/signin', '/app/../../auth/signup', '/application', '/app\\\\example.com', '/app/\nexample']) {
    assert.equal(nextAccountPath('?next=' + encodeURIComponent(next)), '/app/dashboard', next)
  }
})

test('registration validation rejects invalid accounts without saving credentials', async () => {
  await assert.rejects(auth.signUp('bad-email', 'long-password', 'Student'), /email/)
  await assert.rejects(auth.signUp('valid@example.com', 'short', 'Student'), /8 characters/)
  await assert.rejects(auth.signUp('valid@example.com', 'long-password', ' '), /name/)
  assert.equal(memory.has('topg_creds'), false)
})

test('legacy passwords remain usable at login and student details must be valid', () => {
  assert.equal(signInSchema.safeParse({ email: 'student@example.com', password: 'old' }).success, true)
  assert.equal(studentDetailsSchema.safeParse({ faculty: 'science', department: 'mls', level: '100' }).success, true)
  assert.equal(studentDetailsSchema.safeParse({ faculty: 'science', department: 'law', level: '100' }).success, false)
  assert.equal(studentDetailsSchema.safeParse({ faculty: '', department: '', level: '' }).success, false)
})

test('local preview never claims to send confirmation or recovery emails', async () => {
  await assert.rejects(auth.resendConfirmation('student@example.com'), /unavailable in local preview/)
  await assert.rejects(auth.requestPasswordReset('student@example.com'), /unavailable in local preview/)
  await assert.rejects(auth.updatePassword('new-password'), /unavailable in local preview/)
})

test('auth failures retain actionable messages without exposing unknown server errors', () => {
  assert.match(auth.authErrorMessage({ code: 'invalid_credentials' }, 'Fallback'), /Incorrect/)
  assert.match(auth.authErrorMessage({ code: 'over_email_send_rate_limit' }, 'Fallback'), /wait/)
  assert.match(auth.authErrorMessage(new TypeError('Failed to fetch'), 'Fallback'), /connection/)
  assert.equal(auth.authErrorMessage(new Error('Internal SQL detail'), 'Unable to continue.'), 'Unable to continue.')
})

const { resolveBackendConfig } = await server.ssrLoadModule('/src/lib/backendConfig.ts')
test('Supabase configuration fails closed and rejects privileged browser keys', () => {
  const url = 'https://topg-test.supabase.co'
  const publicKey = 'sb_publishable_testonly'
  const jwt = role => 'e30.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.signature'
  const valid = resolveBackendConfig({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: publicKey })
  assert.equal(valid.configured, true)
  assert.equal(valid.key, publicKey)
  assert.equal(resolveBackendConfig({}).hasConfiguration, false)
  assert.equal(resolveBackendConfig({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: jwt('anon') }).configured, true)
  for (const env of [
    { VITE_SUPABASE_URL: url },
    { VITE_SUPABASE_PUBLISHABLE_KEY: publicKey },
    { VITE_SUPABASE_URL: 'http://remote.example', VITE_SUPABASE_PUBLISHABLE_KEY: publicKey },
    { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_private' },
    { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: jwt('service_role') },
    { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: publicKey, VITE_SUPABASE_ANON_KEY: jwt('service_role') },
  ]) {
    const result = resolveBackendConfig(env)
    assert.equal(result.hasConfiguration, true)
    assert.equal(result.configured, false)
    assert.ok(result.error)
    assert.equal(result.error.includes('sb_secret_private'), false)
  }
})
