// POST /api/gemini: keeps GEMINI_API_KEY on the server.
// Body: { prompt, model?, json? }  ->  { text } | { error }
import { proxyGemini, originAllowed } from '@/src/server/gemini.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  if (!originAllowed(request.headers.get('origin'), process.env.ALLOWED_ORIGIN)) {
    return Response.json({ error: 'Origin not allowed' }, { status: 403 });
  }
  let body;
  try { body = await request.json(); } catch { return Response.json({ error: 'Body must be JSON' }, { status: 400 }); }
  const { status, body: out } = await proxyGemini(body, {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
  });
  return Response.json(out, { status });
}
