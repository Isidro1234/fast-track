import Link from 'next/link';

/** Shared top bar. `variant` is "warm" (community/login) or "dark" (food bank console). */
export default function Header({ variant = 'warm', active = 'community', children }) {
  return (
    <header className={`topbar topbar--${variant}`}>
      <Link href="/" className="brand" aria-label="FastTrack home">
        <span className="brand-mark" aria-hidden="true">🥕</span>
        <span>FastTrack</span>
      </Link>
      <nav className="seg" aria-label="Sections">
        <Link href="/" className={active === 'community' ? 'on' : ''} aria-current={active === 'community' ? 'page' : undefined}>Find food</Link>
        <Link href="/foodbank" className={active === 'foodbank' ? 'on' : ''} aria-current={active === 'foodbank' ? 'page' : undefined}>
          <span aria-hidden="true">🔒 </span>Food bank
        </Link>
      </nav>
      <div className="topbar-extra">{children}</div>
    </header>
  );
}
