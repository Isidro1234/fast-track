import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { COOKIE, verifySession, demoMode, DEMO } from '@/src/server/auth.js';
import Header from '../components/Header';
import LoginForm from './LoginForm';

export const metadata = { title: 'Food bank staff sign in' };

export default async function LoginPage() {
  if (verifySession((await cookies()).get(COOKIE)?.value)) redirect('/foodbank');
  return (
    <div className="community theme-warm login-page">
      <Header variant="warm" active="foodbank" />
      <section className="login-wrap">
        <div className="login-card">
          <span className="brand-mark login-mark" aria-hidden="true">🔒</span>
          <p className="eyebrow">Food bank staff</p>
          <h1>Sign in to the console</h1>
          <p className="muted">Load the warehouse exports, review recommended routes and add food to the Find food map.</p>
          <LoginForm demo={demoMode() ? DEMO : null} />
        </div>
        <p className="fineprint">Looking for free food? <a href="/">Find food near you</a>. No account needed.</p>
      </section>
    </div>
  );
}
