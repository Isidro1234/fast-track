import { sessionCookie } from '@/src/server/auth.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': sessionCookie(null) } });
}
