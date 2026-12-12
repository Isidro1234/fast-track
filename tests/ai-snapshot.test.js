import { describe, it, expect, vi, beforeEach } from 'vitest';
import { parseAiReply, aiRank, buildPrompt } from '@/src/lib/ai.js';
import { sanitizeSnapshot, writeSnapshot, readSnapshot, _reset } from '@/src/server/snapshot.js';

const plan = { candidates: [{ partnerId: 'A', travelMin: 10, km: 5, marginDays: 2, distribution: { date: '2026-12-12', start: '10:00', households: 30 } }, { partnerId: 'B', travelMin: 30, km: 20, marginDays: 1, distribution: { date: '2026-12-13', start: '09:00', households: 50 } }] };
const food = { name: 'Bread', category: 'Bakery', storage: 'Dry', lbs: 500, daysLeft: 3, expiresOn: '2026-12-14' };
const byId = { A: { name: 'Alpha' }, B: { name: 'Beta' } };

describe('AI reply validation', () => {
  it('keeps only partner IDs that were offered', () => {
    expect(parseAiReply('{"partnerIds":["B","Z","A","B"],"reason":"ok"}', ['A', 'B'])).toEqual({ partnerIds: ['B', 'A'], reason: 'ok' });
  });
  it('rejects invented-only IDs, bad JSON and wrong shapes', () => {
    expect(parseAiReply('{"partnerIds":["Z"]}', ['A'])).toBeNull();
    expect(parseAiReply('not json', ['A'])).toBeNull();
    expect(parseAiReply('{"ids":[]}', ['A'])).toBeNull();
  });
  it('accepts fenced JSON and an empty list', () => {
    expect(parseAiReply('```json\n{"partnerIds":[],"reason":"compost"}\n```', ['A'])).toEqual({ partnerIds: [], reason: 'compost' });
  });
  it('sends only candidate data in the prompt', () => {
    const p = buildPrompt(food, plan, byId);
    expect(p).toContain('"id":"A"');
    expect(p).toContain('Staff make the final decision');
  });
});

describe('aiRank', () => {
  it('returns the validated AI ranking', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ text: '{"partnerIds":["B"],"reason":"bigger"}' }) }));
    expect(await aiRank(food, plan, byId, fetchImpl)).toEqual({ partnerIds: ['B'], reason: 'bigger', source: 'ai' });
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/gemini');
  });
  it('returns null (rules fallback) when the server has no key or the network fails', async () => {
    expect(await aiRank(food, plan, byId, async () => ({ ok: false, json: async () => ({}) }))).toBeNull();
    expect(await aiRank(food, plan, byId, async () => { throw new Error('offline'); })).toBeNull();
  });
  it('does not call the AI when there are no candidates', async () => {
    const f = vi.fn();
    expect(await aiRank(food, { candidates: [] }, byId, f)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});

describe('snapshot store', () => {
  beforeEach(() => _reset());
  const snap = { asOf: '2026-12-11', foodBank: { name: 'FB', lat: 30.2, lng: -95.4 }, pantries: [{ id: 'A', name: 'Alpha', lat: 30.3, lng: -95.5, secret: 'x', foods: [{ name: 'Bread', until: '2026-12-14', lbs: 900 }] }, { id: 'bad', name: 'No coords' }] };

  it('strips unknown fields and pantries without coordinates', () => {
    const s = sanitizeSnapshot(snap);
    expect(s.pantries).toHaveLength(1);
    expect(s.pantries[0]).not.toHaveProperty('secret');
    expect(s.pantries[0].foods[0]).not.toHaveProperty('lbs');
    expect(sanitizeSnapshot({})).toBeNull();
  });
  it('stores in memory and reads it back', async () => {
    expect(await readSnapshot({})).toBeNull();
    const r = await writeSnapshot(snap, '', {});
    expect(r.status).toBe(200);
    expect((await readSnapshot({})).pantries[0].name).toBe('Alpha');
  });
  it('requires PUBLISH_TOKEN when one is configured', async () => {
    expect((await writeSnapshot(snap, 'wrong', { PUBLISH_TOKEN: 'abc' })).status).toBe(401);
    expect((await writeSnapshot(snap, 'abc', { PUBLISH_TOKEN: 'abc' })).status).toBe(200);
  });
  it('rejects a bad body', async () => {
    expect((await writeSnapshot({ nope: 1 }, '', {})).status).toBe(400);
  });
  it('uses Supabase REST with the service key when configured', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => [{ data: { pantries: [] } }] }));
    const env = { SUPABASE_URL: 'https://x.supabase.co/', SUPABASE_SERVICE_ROLE_KEY: 'svc' };
    await writeSnapshot(snap, '', env, fetchImpl);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://x.supabase.co/rest/v1/snapshots');
    expect(fetchImpl.mock.calls[0][1].headers.apikey).toBe('svc');
    expect(await readSnapshot(env, fetchImpl)).toEqual({ pantries: [] });
  });
});
