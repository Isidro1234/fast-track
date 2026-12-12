import { describe, it, expect, beforeEach } from 'vitest';
import {
  accounts, demoMode, checkLogin, createSession, verifySession, readCookie, sessionCookie,
  sessionFromRequest, rateLimited, noteFailure, _resetAttempts, DEMO, COOKIE,
} from '@/src/server/auth.js';

const ENV = { NODE_ENV: 'production', AUTH_SECRET: 'x'.repeat(32), STAFF_ACCOUNTS: 'Ana@FB.org:s3cret-pass, bo@fb.org:pw:with:colons' };

describe('staff accounts', () => {
  it('parses STAFF_ACCOUNTS (case-insensitive emails, colons allowed in passwords)', () => {
    const a = accounts(ENV);
    expect(a.get('ana@fb.org')).toBe('s3cret-pass');
    expect(a.get('bo@fb.org')).toBe('pw:with:colons');
  });
  it('offers the demo account only in development with no accounts configured', () => {
    expect(accounts({ NODE_ENV: 'development' }).get(DEMO.email)).toBe(DEMO.password);
    expect(accounts({ NODE_ENV: 'production' }).size).toBe(0);
    expect(demoMode({ NODE_ENV: 'development' })).toBe(true);
    expect(demoMode(ENV)).toBe(false);
  });
  it('checks passwords', () => {
    expect(checkLogin('ana@fb.org', 's3cret-pass', ENV)).toBe(true);
    expect(checkLogin(' ANA@fb.org ', 's3cret-pass', ENV)).toBe(true);
    expect(checkLogin('ana@fb.org', 'wrong', ENV)).toBe(false);
    expect(checkLogin('nobody@fb.org', '', ENV)).toBe(false);
    expect(checkLogin('', undefined, ENV)).toBe(false);
  });
});

describe('sessions', () => {
  it('round-trips a signed session and rejects tampering', () => {
    const t = createSession('ana@fb.org', ENV, 1000);
    expect(verifySession(t, ENV, 2000)).toEqual({ email: 'ana@fb.org' });
    const [payload, sig] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ email: 'bo@fb.org', exp: 9e15 })).toString('base64url');
    expect(verifySession(`${forged}.${sig}`, ENV, 2000)).toBeNull();
    expect(verifySession(`${payload}.x${sig.slice(1)}`, ENV, 2000)).toBeNull();
    expect(verifySession(t, { ...ENV, AUTH_SECRET: 'y'.repeat(32) }, 2000)).toBeNull();
    expect(verifySession('garbage', ENV)).toBeNull();
    expect(verifySession(undefined, ENV)).toBeNull();
  });
  it('expires after 12 hours and when the account is removed', () => {
    const t = createSession('ana@fb.org', ENV, 0);
    expect(verifySession(t, ENV, 13 * 3600e3)).toBeNull();
    expect(verifySession(t, { ...ENV, STAFF_ACCOUNTS: 'bo@fb.org:x' }, 1000)).toBeNull();
  });
  it('refuses to sign in production without AUTH_SECRET', () => {
    expect(() => createSession('ana@fb.org', { ...ENV, AUTH_SECRET: '' })).toThrow(/AUTH_SECRET/);
  });
  it('reads the cookie from a request and builds HttpOnly cookies', () => {
    const t = createSession('ana@fb.org', ENV);
    const req = new Request('http://x', { headers: { cookie: `a=1; ${COOKIE}=${t}; b=2` } });
    expect(readCookie(`a=1; ${COOKIE}=${t}`)).toBe(t);
    expect(sessionFromRequest(req, ENV)).toEqual({ email: 'ana@fb.org' });
    expect(sessionCookie(t, ENV)).toMatch(/HttpOnly; SameSite=Lax; Max-Age=43200; Secure$/);
    expect(sessionCookie(null, { NODE_ENV: 'development' })).toMatch(/Max-Age=0$/);
  });
});

describe('login rate limit', () => {
  beforeEach(() => _resetAttempts());
  it('blocks an IP after 8 failures for 10 minutes', () => {
    for (let i = 0; i < 8; i++) noteFailure('1.2.3.4', 0);
    expect(rateLimited('1.2.3.4', 1000)).toBe(true);
    expect(rateLimited('5.6.7.8', 1000)).toBe(false);
    expect(rateLimited('1.2.3.4', 11 * 60e3)).toBe(false);
  });
});
