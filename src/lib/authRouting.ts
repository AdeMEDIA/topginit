const DEFAULT_DESTINATION = '/app/dashboard'

// Only restore destinations inside the app, never an external URL or auth page.
export function nextAccountPath(search: string): string {
  const candidate = new URLSearchParams(search).get('next')
  if (!candidate || !candidate.startsWith('/') || candidate.startsWith('//') || /[\\\\\u0000-\u0020]/.test(candidate)) return DEFAULT_DESTINATION
  try {
    const url = new URL(candidate, 'https://topg.invalid')
    if (url.origin !== 'https://topg.invalid' || !(url.pathname === '/app' || url.pathname.startsWith('/app/'))) return DEFAULT_DESTINATION
    return url.pathname + url.search + url.hash
  } catch { return DEFAULT_DESTINATION }
}

export function accountPath(path: '/auth/signin' | '/auth/signup' | '/onboarding', next: string): string {
  return next === DEFAULT_DESTINATION ? path : path + '?next=' + encodeURIComponent(next)
}
