import { Link } from 'react-router-dom'
export function Brand({ light = false }: { light?: boolean }) {
  return <Link to="/app/dashboard" className={'brand ' + (light ? 'brand-light' : '')} aria-label="TopG home">
    <span className="brand-mark" aria-hidden="true"><span /><span /><span /></span>
    <span>topg<span className="brand-dot">.</span><small>Building minds beyond the ordinary</small></span>
  </Link>
}
