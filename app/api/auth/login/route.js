import { checkLogin, createSession, sessionCookie, rateLimited, noteFailure } from '@/src/server/auth.js';
import { originAllowed } from '@/src/server/gemini.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  if (!originAllowed(request.headers.get('origin'), process.env.ALLOWED_ORIGIN)) {
    return Response.json({ error: 'Origin not allowed' }, { status: 403 });
  }
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local';
  if (rateLimited(ip)) return Response.json({ error: 'Too many attempts. Try again in a few minutes.' }, { status: 429 });
  let body;
  try { body = await request.json(); } catch { return Response.json({ error: 'Invalid request' }, { status: 400 }); }
  const email = String(body?.email || '').trim().toLowerCase();
  let ok = false;
  try { ok = checkLogin(email, body?.password, process.env); } catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
  if (!ok) { noteFailure(ip); return Response.json({ error: 'Wrong email or password.' }, { status: 401 }); }
  return Response.json({ ok: true, email }, { headers: { 'Set-Cookie': sessionCookie(createSession(email, process.env)) } });
}
