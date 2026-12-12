import { describe, it, expect, vi } from 'vitest';
import { proxyGemini, originAllowed, MAX_PROMPT } from '@/src/server/gemini.js';

const env = { GEMINI_API_KEY: 'server-key', GEMINI_MODEL: 'gemini-2.5-flash' };
const reply = (status, data) => vi.fn().mockResolvedValue({ ok: status < 400, status, json: () => Promise.resolve(data) });

describe('proxyGemini', () => {
  it('requires a server key', async () => {
    const r = await proxyGemini({ prompt: 'hi' }, {}, vi.fn());
    expect(r.status).toBe(500);
    expect(r.body.error).toMatch(/GEMINI_API_KEY/);
  });

  it('validates the prompt', async () => {
    expect((await proxyGemini({}, env, vi.fn())).status).toBe(400);
    expect((await proxyGemini({ prompt: 'x'.repeat(MAX_PROMPT + 1) }, env, vi.fn())).status).toBe(413);
  });

  it('sends the key in a header and returns the text', async () => {
    const f = reply(200, { candidates: [{ content: { parts: [{ text: 'Hello' }, { text: ' world' }] } }] });
    const r = await proxyGemini({ prompt: 'hi', json: true }, env, f);
    expect(r).toEqual({ status: 200, body: { text: 'Hello world' } });
    const [url, init] = f.mock.calls[0];
    expect(url).toContain('/models/gemini-2.5-flash:generateContent');
    expect(url).not.toContain('server-key');
    expect(init.headers['x-goog-api-key']).toBe('server-key');
    expect(JSON.parse(init.body).generationConfig.responseMimeType).toBe('application/json');
  });

  it('only accepts well-formed model names', async () => {
    const f = reply(200, { candidates: [{ content: { parts: [{ text: 'ok' }] } }] });
    await proxyGemini({ prompt: 'hi', model: '../../evil' }, env, f);
    expect(f.mock.calls[0][0]).toContain('/models/gemini-2.5-flash:');
    await proxyGemini({ prompt: 'hi', model: 'gemini-3-pro' }, env, f);
    expect(f.mock.calls[1][0]).toContain('/models/gemini-3-pro:');
  });

  it('maps upstream errors to 502', async () => {
    expect((await proxyGemini({ prompt: 'hi' }, env, reply(400, { error: { message: 'API key not valid' } }))).body.error).toBe('API key not valid');
    expect((await proxyGemini({ prompt: 'hi' }, env, reply(200, { candidates: [] }))).status).toBe(502);
    expect((await proxyGemini({ prompt: 'hi' }, env, vi.fn().mockRejectedValue(new Error('down')))).body.error).toMatch(/down/);
  });
});

describe('originAllowed', () => {
  it('allows everything when unset, otherwise only listed origins', () => {
    expect(originAllowed('https://evil.example', '')).toBe(true);
    expect(originAllowed('https://a.app', 'https://a.app, http://localhost:3000')).toBe(true);
    expect(originAllowed('http://localhost:3000', 'https://a.app, http://localhost:3000')).toBe(true);
    expect(originAllowed('https://evil.example', 'https://a.app')).toBe(false);
    expect(originAllowed(null, 'https://a.app')).toBe(true); // same-origin requests may omit Origin
  });
});
