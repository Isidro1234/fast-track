'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginForm({ demo }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error || 'Sign-in failed.'); setBusy(false); return; }
      router.replace('/foodbank');
      router.refresh();
    } catch {
      setError('Can’t reach the server. Check your connection.'); setBusy(false);
    }
  };

  return (
    <form className="login-form" onSubmit={submit}>
      <label htmlFor="email">Email</label>
      <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <label htmlFor="password">Password</label>
      <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <p className="note-bad" role="alert">{error}</p>}
      <button className="btn btn-olive btn-block" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      {demo && (
        <p className="demo-hint">
          Demo mode (no <code>STAFF_ACCOUNTS</code> set): <button type="button" className="link" onClick={() => { setEmail(demo.email); setPassword(demo.password); }}>use the demo account</button>
        </p>
      )}
    </form>
  );
}
