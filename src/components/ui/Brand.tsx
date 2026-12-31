import { Link } from 'react-router-dom'
export function Brand({ light = false, to = "/app/dashboard" }: { light?: boolean; to?: string }) {
  return <Link to={to} className={'brand ' + (light ? 'brand-light' : '')} aria-label="TopG home">
    <span className="brand-mark" aria-hidden="true"><span /><span /><span /></span>
    <span>topg<span className="brand-dot">.</span><small>Building minds beyond the ordinary</small></span>
  </Link>
}
