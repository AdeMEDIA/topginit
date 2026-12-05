export interface BackendEnvironment {
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_PUBLISHABLE_KEY?: string
  VITE_SUPABASE_ANON_KEY?: string
  [name: string]: unknown
}

export interface BackendConfiguration {
  url: string
  key: string
  hasConfiguration: boolean
  configured: boolean
  error: string
}

function legacyKeyRole(value: string): unknown {
  try {
    const parts = value.split('.')
    if (parts.length !== 3 || !parts.every(part => /^[A-Za-z0-9_-]+$/.test(part))) return undefined
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '=')))?.role
  } catch { return undefined }
}

function browserSafeKey(value: string): boolean {
  return /^sb_publishable_[A-Za-z0-9_-]+$/.test(value) || legacyKeyRole(value) === 'anon'
}

// Shared by the browser and Vite so a bad or privileged key fails before bundling.
// Error strings deliberately never contain environment values.
export function resolveBackendConfig(env: BackendEnvironment): BackendConfiguration {
  const url = env.VITE_SUPABASE_URL?.trim() ?? ''
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? ''
  const legacyKey = env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''
  const key = publishableKey || legacyKey
  const privilegedPublicValue = Object.entries(env).some(([name, value]) => {
    if (!name.startsWith('VITE_') || typeof value !== 'string') return false
    const trimmed = value.trim()
    return trimmed.startsWith('sb_secret_') || legacyKeyRole(trimmed) === 'service_role'
  })
  const hasConfiguration = Boolean(url || publishableKey || legacyKey || privilegedPublicValue)
  const result = (error = ''): BackendConfiguration => ({
    url, key: error ? '' : key, hasConfiguration, configured: hasConfiguration && !error, error,
  })

  if (privilegedPublicValue) return result('A secret or service-role key is set in a VITE_ environment variable. Remove it and use a Supabase publishable key or legacy anon key.')
  if (!hasConfiguration) return result()
  if (!url || !key) return result('Account services are not configured correctly. Set both the Supabase project URL and publishable key.')
  try {
    const parsed = new URL(url)
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
    if ((parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) || parsed.username || parsed.password || parsed.search || parsed.hash || !['', '/'].includes(parsed.pathname)) {
      return result('The Supabase project URL is invalid. Use the HTTPS project URL from Supabase.')
    }
  } catch { return result('The Supabase project URL is invalid. Use the project URL from Supabase.') }
  if ([publishableKey, legacyKey].filter(Boolean).some(value => !browserSafeKey(value))) {
    return result('Use a valid Supabase publishable key or legacy anon key. Other keys cannot be used in the browser.')
  }
  return result()
}
