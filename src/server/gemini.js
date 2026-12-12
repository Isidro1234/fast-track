// Server-only Gemini proxy logic, kept framework-free so it can be unit tested.
// Used by app/api/gemini/route.js. Never import this from browser code.

export const MAX_PROMPT = 20000;
const MODEL_RE = /^gemini-[\w.-]{1,40}$/;

/**
 * @param {{prompt?:string, model?:string, json?:boolean}} body  request body from the browser
 * @param {{GEMINI_API_KEY?:string, GEMINI_MODEL?:string}} env
 * @param {typeof fetch} fetchImpl
 * @returns {Promise<{status:number, body:{text?:string, error?:string}}>}
 */
export async function proxyGemini(body, env, fetchImpl = fetch) {
  const key = env.GEMINI_API_KEY;
  if (!key) return { status: 500, body: { error: 'GEMINI_API_KEY is not set on the server' } };
  const prompt = typeof body?.prompt === 'string' ? body.prompt : '';
  if (!prompt) return { status: 400, body: { error: 'Missing prompt' } };
  if (prompt.length > MAX_PROMPT) return { status: 413, body: { error: 'Prompt too long' } };
  const model = MODEL_RE.test(body.model || '') ? body.model : (MODEL_RE.test(env.GEMINI_MODEL || '') ? env.GEMINI_MODEL : 'gemini-2.5-flash');

  try {
    const r = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, ...(body.json ? { responseMimeType: 'application/json' } : {}) },
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return { status: 502, body: { error: data.error?.message || `Gemini error ${r.status}` } };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    if (!text) return { status: 502, body: { error: 'Gemini returned no text' } };
    return { status: 200, body: { text } };
  } catch (e) {
    return { status: 502, body: { error: `Could not reach Gemini: ${e.message}` } };
  }
}

/** Optional origin lock: if ALLOWED_ORIGIN is set, reject cross-site calls. */
export function originAllowed(origin, allowed) {
  if (!allowed || !origin) return true;
  return allowed.split(',').map((s) => s.trim()).includes(origin);
}
