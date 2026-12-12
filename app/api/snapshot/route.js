// Public snapshot of pantries with food to pick up (shown on "Find food").
// GET: anyone. POST: signed-in food bank staff only.
import { readSnapshot, writeSnapshot, MAX_BYTES } from '@/src/server/snapshot.js';
import { originAllowed } from '@/src/server/gemini.js';
import { sessionFromRequest } from '@/src/server/auth.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const snap = await readSnapshot(process.env);
  return Response.json(snap || { pantries: [], asOf: null, publishedAt: null }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request) {
  if (!originAllowed(request.headers.get('origin'), process.env.ALLOWED_ORIGIN)) {
    return Response.json({ error: 'Origin not allowed' }, { status: 403 });
  }
  if (!sessionFromRequest(request)) return Response.json({ error: 'Your staff session has ended. Sign in again.' }, { status: 401 });
  const text = await request.text();
  if (text.length > MAX_BYTES * 2) return Response.json({ error: 'Snapshot too large' }, { status: 413 });
  let body;
  try { body = JSON.parse(text); } catch { return Response.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const out = await writeSnapshot(body, process.env);
  return Response.json(out.body, { status: out.status });
}
