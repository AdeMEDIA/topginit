import test, { after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const client = { auth: {} }
globalThis.__topgPasswordRecoveryClient = client
const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, appType: 'custom',
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  plugins: [{
    name: 'password-recovery-backend-stub', enforce: 'pre',
    load(id) {
      if (id.replaceAll('\\', '/').split('?')[0].endsWith('/src/lib/backend.ts')) {
        return 'export const supabase = globalThis.__topgPasswordRecoveryClient; export const localPreview = false; export const backendConfigurationError = "";'
      }
    },
  }],
  define: {
    'import.meta.env.VITE_SUPABASE_URL': '""',
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '""',
    'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
  },
  server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true },
})
after(async () => {
  await server.close()
  delete globalThis.__topgPasswordRecoveryClient
})
const auth = await server.ssrLoadModule('/src/services/auth.ts')
const session = { access_token: 'test-only-token', user: { id: 'test-student' } }
beforeEach(() => {
  client.auth.initialize = async () => ({ error: null })
  client.auth.getSession = async () => ({ data: { session }, error: null })
  client.auth.updateUser = async () => ({ data: { user: session.user }, error: null })
})

test('password recovery waits for callback initialization before reading the session', async () => {
  let completeInitialization
  const initialization = new Promise(resolve => { completeInitialization = resolve })
  let sessionReads = 0
  client.auth.initialize = () => initialization
  client.auth.getSession = async () => {
    sessionReads += 1
    return { data: { session }, error: null }
  }
  let settled = false
  const pending = auth.getPasswordRecoveryState().then(result => { settled = true; return result })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(settled, false)
  assert.equal(sessionReads, 0)
  completeInitialization({ error: null })
  assert.deepEqual(await pending, { status: 'ready' })
  assert.equal(sessionReads, 1)
})

test('password recovery rejects a missing session before presenting an update form', async () => {
  client.auth.getSession = async () => ({ data: { session: null }, error: null })
  const result = await auth.getPasswordRecoveryState()
  assert.equal(result.status, 'invalid')
  assert.match(result.message, /link|session/i)
})

test('an invalid recovery callback cannot be accepted using an unrelated existing session', async () => {
  client.auth.initialize = async () => ({ error: { code: 'otp_expired', message: 'Token expired' } })
  const result = await auth.getPasswordRecoveryState()
  assert.equal(result.status, 'invalid')
  assert.match(result.message, /link|expired/i)
})

test('an expired implicit callback is invalid even though the SDK reports HTTP status 500', async () => {
  const expiredCallback = new Error('Email link is invalid or has expired')
  expiredCallback.name = 'AuthImplicitGrantRedirectError'
  expiredCallback.status = 500
  expiredCallback.details = { error: 'access_denied', code: 'otp_expired' }
  client.auth.initialize = async () => ({ error: expiredCallback })
  const result = await auth.getPasswordRecoveryState()
  assert.equal(result.status, 'invalid')
  assert.match(result.message, /link|expired/i)
})

test('a restored session remains usable after refresh without another recovery callback', async () => {
  assert.deepEqual(await auth.getPasswordRecoveryState(), { status: 'ready' })
  assert.deepEqual(await auth.getPasswordRecoveryState(), { status: 'ready' })
})

test('an initialization network failure is retryable without declaring the link invalid', async () => {
  client.auth.initialize = async () => { throw new TypeError('Failed to fetch') }
  const failed = await auth.getPasswordRecoveryState()
  assert.equal(failed.status, 'error')
  assert.match(failed.message, /connection|try again/i)
  client.auth.initialize = async () => ({ error: null })
  assert.deepEqual(await auth.getPasswordRecoveryState(), { status: 'ready' })
})

test('an SDK network error returned during initialization remains retryable', async () => {
  const networkFailure = new Error('Failed to fetch')
  networkFailure.name = 'AuthRetryableFetchError'
  networkFailure.status = 0
  client.auth.initialize = async () => ({ error: networkFailure })
  const result = await auth.getPasswordRecoveryState()
  assert.equal(result.status, 'error')
  assert.match(result.message, /connection|try again/i)
})

test('session lookup failures remain retryable and do not enable password updates', async () => {
  client.auth.getSession = async () => ({ data: { session: null }, error: new TypeError('Network request failed') })
  const failed = await auth.getPasswordRecoveryState()
  assert.equal(failed.status, 'error')
  assert.match(failed.message, /connection|try again/i)
  client.auth.getSession = async () => ({ data: { session }, error: null })
  assert.deepEqual(await auth.getPasswordRecoveryState(), { status: 'ready' })
})

test('a thrown session lookup failure returns a retryable recovery state', async () => {
  client.auth.getSession = async () => { throw new Error('Internal auth detail') }
  const result = await auth.getPasswordRecoveryState()
  assert.equal(result.status, 'error')
  assert.ok(result.message)
  assert.equal(result.message.includes('Internal auth detail'), false)
})

test('losing the session during password update returns a recovery-specific error code', async () => {
  const missingSession = new Error('Auth session missing!')
  missingSession.name = 'AuthSessionMissingError'
  client.auth.updateUser = async () => ({ data: { user: null }, error: missingSession })
  await assert.rejects(auth.updatePassword('replacement-password'), error => {
    assert.equal(error.name, 'AuthError')
    assert.equal(error.code, 'recovery_session_missing')
    assert.match(error.message, /reset link|session/i)
    return true
  })
})

test('email rate limits do not promise an unsupported one-minute recovery', () => {
  for (const code of ['over_email_send_rate_limit', 'over_request_rate_limit']) {
    const message = auth.authErrorMessage({ code }, 'Fallback')
    assert.notEqual(message, 'Fallback')
    assert.doesNotMatch(message, /a minute|one minute|1 minute|60 seconds/i)
  }
})
