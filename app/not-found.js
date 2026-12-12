import Link from 'next/link';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <div className="community theme-warm" style={{ display: 'grid', placeItems: 'center', padding: '4rem 1rem' }}>
      <div className="empty-card" style={{ textAlign: 'center', maxWidth: 420 }}>
        <p style={{ fontSize: '3rem', margin: 0 }} aria-hidden="true">🧭</p>
        <h1>Page not found</h1>
        <p>That page doesn&apos;t exist.</p>
        <Link className="btn btn-olive" href="/">Find food near you</Link>
      </div>
    </div>
  );
}
