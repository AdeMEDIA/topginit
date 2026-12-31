import { useEffect, useRef, type ReactNode } from 'react'
import { Brand } from '@/components/ui/Brand'
import { localPreview, backendConfigured } from '@/lib/backend'
import './auth.css'

export function AuthLayout({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    document.title = title + ' | TopG'
    heading.current?.focus()
  }, [title])

  return <div className="account-page">
    <header className="account-header"><Brand to="/" /></header>
    <main className="account-main">
      <section className="account-card" aria-labelledby="account-title">
        <div className="account-heading">
          <h1 id="account-title" ref={heading} tabIndex={-1}>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {!localPreview && !backendConfigured ? <p className="account-alert" role="alert">Account services are not available yet. Please contact the administrator.</p> : children}
      </section>
      {localPreview && <p className="account-preview">Local preview. Accounts are saved in this browser only.</p>}
    </main>
  </div>
}
