// Server-only store for the published community snapshot (which pantries have food to pick up).
// Uses Supabase REST when SUPABASE_URL-style env vars are set (table `snapshots`, columns id text pk, data jsonb),
// otherwise an in-memory store (fine for a demo; resets when the server restarts).
// Only aggregated, public-safe data is accepted: pantry name/town/location, food names and dates.

export const MAX_BYTES = 300_000;
let memory = null;
export const _reset = () => { memory = null; };

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const numOk = (v) => typeof v === 'number' && Number.isFinite(v);

/** Keep only the fields the community page needs. Returns null if the shape is wrong. */
export function sanitizeSnapshot(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.pantries)) return null;
  return {
    asOf: str(s.asOf, 10),
    publishedAt: new Date().toISOString(),
    foodBank: s.foodBank && numOk(s.foodBank.lat) && numOk(s.foodBank.lng) ? { name: str(s.foodBank.name, 120), lat: s.foodBank.lat, lng: s.foodBank.lng } : null,
    pantries: s.pantries.slice(0, 500).filter((p) => p && numOk(p.lat) && numOk(p.lng)).map((p) => ({
      id: str(p.id, 40), name: str(p.name, 120), type: str(p.type, 60), town: str(p.town, 60), zip: str(p.zip, 10),
      lat: p.lat, lng: p.lng,
      next: p.next ? { date: str(p.next.date, 10), start: str(p.next.start, 5), type: str(p.next.type, 60) } : null,
      foods: (Array.isArray(p.foods) ? p.foods : []).slice(0, 60).map((f) => ({
        name: str(f.name, 80), category: str(f.category, 40), raw: str(f.raw, 80), until: str(f.until, 10),
        sameDay: !!f.sameDay, date: str(f.date, 10), start: f.start ? str(f.start, 5) : null,
      })),
    })),
  };
}

const supa = (env) => (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL) && env.SUPABASE_SERVICE_ROLE_KEY
  ? { url: (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL).replace(/\/$/, ''), key: env.SUPABASE_SERVICE_ROLE_KEY } : null;

export async function readSnapshot(env = {}, fetchImpl = fetch) {
  const s = supa(env);
  if (!s) return memory;
  try {
    const r = await fetchImpl(`${s.url}/rest/v1/snapshots?id=eq.current&select=data`, { headers: { apikey: s.key, Authorization: `Bearer ${s.key}` } });
    if (!r.ok) return memory;
    const rows = await r.json();
    return rows?.[0]?.data ?? memory;
  } catch { return memory; }
}

/**
 * @returns {Promise<{status:number, body:object}>}
 */
export async function writeSnapshot(body, token, env = {}, fetchImpl = fetch) {
  if (env.PUBLISH_TOKEN && token !== env.PUBLISH_TOKEN) return { status: 401, body: { error: 'Publishing needs the staff publish token.' } };
  const clean = sanitizeSnapshot(body);
  if (!clean) return { status: 400, body: { error: 'Snapshot must have a pantries list.' } };
  if (JSON.stringify(clean).length > MAX_BYTES) return { status: 413, body: { error: 'Snapshot too large' } };
  memory = clean;
  const s = supa(env);
  if (s) {
    try {
      await fetchImpl(`${s.url}/rest/v1/snapshots`, {
        method: 'POST',
        headers: { apikey: s.key, Authorization: `Bearer ${s.key}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify({ id: 'current', data: clean }),
      });
    } catch { /* memory copy still serves */ }
  }
  return { status: 200, body: { ok: true, pantries: clean.pantries.length, publishedAt: clean.publishedAt } };
}
