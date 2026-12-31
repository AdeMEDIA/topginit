import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { getCourseById } from '@/data/courses'
import { LIBRARY_CATEGORIES } from '@/features/library/libraryCatalogue'

const HOME_TITLE = 'TopG | CBT Practice & Study Materials for FUOYE Students'
const APP_TITLES: Record<string,string> = { dashboard:'Overview',library:'Library',practice:'Practice',exam:'Exam',analytics:'Stats',games:'Games',leaderboard:'Personal bests',profile:'Profile & settings',settings:'Profile & settings',admin:'Administration',result:'Results' }
const AUTH_TITLES: Record<string,string> = { signin:'Log in',signup:'Create account','reset-password':'Reset password','forgot-password':'Forgot password' }
export function routeTitle(pathname: string) {
  const [, root, section, item, detail] = pathname.split('/')
  if (!root) return HOME_TITLE
  if (root === 'auth') return (AUTH_TITLES[section] ?? 'Account') + ' | TopG'
  if (root === 'onboarding') return 'Student details | TopG'
  if (root !== 'app') return 'Page not found | TopG'
  let title = APP_TITLES[section] ?? 'Workspace'
  if (section === 'library' && item === 'category') title = (LIBRARY_CATEGORIES.find(c => c.id === detail)?.label ?? 'Subject') + ' · Library'
  else if (item && ['library','practice','exam'].includes(section)) {
    const course = getCourseById(item)
    if (course) title = (section === 'library' && detail ? (course.topics.find(topic => topic.id === detail)?.name ?? 'Topic') + ' · ' : '') + `${course.code} · ${course.name} · ${APP_TITLES[section]}`
  } else if (section === 'games' && item) title = ({ daily:'Daily challenge',timeattack:'Time Attack',millionaire:'Millionaire',revision:'Quick revision' } as Record<string,string>)[item] ?? title
  return title + ' | TopG'
}
export function RouteDocument() {
  const { pathname } = useLocation()
  useEffect(() => {
    document.title = routeTitle(pathname)
    const robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]')
    if (robots) robots.content = pathname === '/' ? 'index,follow' : 'noindex,nofollow'
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (canonical) canonical.href = 'https://www.topginit.com.ng/'
  }, [pathname])
  return <Outlet />
}
