import { Link, NavLink } from 'react-router-dom';
import { useMagnetic, useScrolled } from '../lib/hooks';

export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="Airflux home">
      <svg viewBox="0 0 64 64" width="30" height="30" aria-hidden="true">
        <rect width="64" height="64" rx="18" fill="#d7ff3a" />
        <path d="M14 44 L32 14 L50 44 Z" fill="none" stroke="#0d0e12" strokeWidth="7" strokeLinejoin="round" />
      </svg>
      <span>airflux</span>
    </Link>
  );
}

export default function Nav({ app = false }: { app?: boolean }) {
  const scrolled = useScrolled();
  const cta = useMagnetic<HTMLAnchorElement>();
  return (
    <header className={`nav ${scrolled ? 'nav--small' : ''} ${app ? 'nav--app' : ''}`}>
      <Logo />
      {!app && (
        <nav aria-label="Main" className="nav__links">
          <a href="#story">Why</a>
          <a href="#features">Product</a>
          <a href="#fx">FX calculator</a>
          <a href="#how">How it works</a>
        </nav>
      )}
      {app ? (
        <NavLink to="/" className="btn btn--ghost btn--sm">← Back to site</NavLink>
      ) : (
        <Link ref={cta} to="/app" className="btn btn--lime btn--sm">Open demo <span aria-hidden>↗</span></Link>
      )}
    </header>
  );
}
