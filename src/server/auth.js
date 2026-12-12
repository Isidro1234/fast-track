// Staff login for the food bank console (server-only).
// Accounts come from the STAFF_ACCOUNTS env var ("email:password,email2:password2").
// Sessions are a signed (HMAC-SHA256) cookie with an expiry; no database needed.
// In development only, if STAFF_ACCOUNTS is unset, a demo account is available.
import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const COOKIE = 'ft_session';
export const SESSION_HOURS = 12;
export const DEMO = { email: 'staff@foodbank.demo', password: 'fasttrack-demo' };

const devSecret = randomBytes(32).toString('hex'); // per process; sessions reset on restart

export function accounts(env = process.env) {
  const raw = env.STAFF_ACCOUNTS || '';
  const map = new Map();
  for (const pair of raw.split(',')) {
    const i = pair.indexOf(':');
    if (i > 0) map.set(pair.slice(0, i).trim().toLowerCase(), pair.slice(i + 1).trim());
  }
  if (!map.size && env.NODE_ENV !== 'production') map.set(DEMO.email, DEMO.password);
  return map;
}
export const demoMode = (env = process.env) => !env.STAFF_ACCOUNTS && env.NODE_ENV !== 'production';

function secret(env) {
  if (env.AUTH_SECRET && env.AUTH_SECRET.length >= 16) return env.AUTH_SECRET;
  if (env.NODE_ENV === 'production') throw new Error('AUTH_SECRET (16+ characters) must be set in production');
  return devSecret;
}
const sha = (s) => createHash('sha256').update(String(s)).digest();
const sign = (data, env) => createHmac('sha256', secret(env)).update(data).digest('base64url');

/** Constant-time password check. */
export function checkLogin(email, password, env = process.env) {
  const expected = accounts(env).get(String(email || '').trim().toLowerCase());
  const ok = timingSafeEqual(sha(password || ''), sha(expected ?? randomBytes(16).toString('hex')));
  return ok && expected !== undefined;
}

export function createSession(email, env = process.env, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ email, exp: now + SESSION_HOURS * 3600e3 })).toString('base64url');
  return `${payload}.${sign(payload, env)}`;
}

export function verifySession(token, env = process.env, now = Date.now()) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  let expected;
  try { expected = sign(payload, env); } catch { return null; }
  const a = Buffer.from(sig || ''), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!data.exp || data.exp < now || !accounts(env).has(data.email)) return null; // removed accounts lose access
    return { email: data.email };
  } catch { return null; }
}

export function readCookie(header, name = COOKIE) {
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}
export const sessionFromRequest = (request, env = process.env) => verifySession(readCookie(request.headers.get('cookie')), env);

export function sessionCookie(token, env = process.env) {
  const secure = env.NODE_ENV === 'production' ? '; Secure' : '';
  return token
    ? `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_HOURS * 3600}${secure}`
    : `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

/* Simple in-memory brute-force brake: 8 failed attempts per IP per 10 minutes. */
const attempts = new Map();
export function rateLimited(ip, now = Date.now()) {
  const a = attempts.get(ip);
  return !!a && a.reset > now && a.count >= 8;
}
export function noteFailure(ip, now = Date.now()) {
  const a = attempts.get(ip);
  if (!a || a.reset <= now) attempts.set(ip, { count: 1, reset: now + 10 * 60e3 });
  else a.count++;
}
export const _resetAttempts = () => attempts.clear();
