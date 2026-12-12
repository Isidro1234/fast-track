import './globals.css';

export const metadata = {
  title: { default: 'FastTrack · near-date food, routed in time', template: '%s · FastTrack' },
  description: 'FastTrack turns a food bank’s exports into recommended routes for near-date food, and shows neighbours which pantries have fresh food to pick up.',
  icons: { icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🥕</text></svg>" },
};

export const viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <main id="main" tabIndex={-1}>{children}</main>
      </body>
    </html>
  );
}
