// OpenStreetMap ecosystem: Nominatim (geocoding) + OSRM (road distance/time).
// Both are free community services with usage policies, so we:
//   - cache every result in localStorage,
//   - send at most 1 Nominatim request per second,
//   - ask OSRM for a whole distance table in one request,
//   - fall back to straight-line (haversine) estimates when OSRM is down.
import { config } from './config.js';

const CACHE_KEY = 'fasttrack_geo_cache_v1';
const ls = () => (typeof window !== 'undefined' && window.localStorage ? window.localStorage : null);
const cache = (() => { try { return JSON.parse(ls()?.getItem(CACHE_KEY)) || { geo: {}, route: {} }; } catch { return { geo: {}, route: {} }; } })();
const persist = () => { try { ls()?.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* quota: ignore */ } };
export const clearGeoCache = () => { cache.geo = {}; cache.route = {}; persist(); };

export function haversineKm(a, b) {
  const R = 6371, r = (x) => (x * Math.PI) / 180;
  const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** Straight-line distance × 1.3 road factor, at ~45 km/h average plus 3 min. */
export function estimateRoute(a, b) {
  const km = haversineKm(a, b) * 1.3;
  return { km: +km.toFixed(1), min: Math.round((km / 45) * 60 + 3), source: 'estimate' };
}

async function fetchWithTimeout(url, ms = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { signal: ctrl.signal }); } finally { clearTimeout(t); }
}

/* ---------------- Nominatim ---------------- */
let nominatimQueue = Promise.resolve();
let lastNominatim = 0;
/** Geocode a free-text address. Resolves to {lat, lng, display} or null. */
export function geocode(query) {
  const key = query.trim().toLowerCase();
  if (!key) return Promise.resolve(null);
  if (cache.geo[key]) return Promise.resolve(cache.geo[key]);
  const job = nominatimQueue.then(async () => {
    const wait = Math.max(0, lastNominatim + 1100 - Date.now());
    if (wait) await new Promise((r) => setTimeout(r, wait));
    lastNominatim = Date.now();
    const url = `${config.nominatimUrl}/search?format=jsonv2&limit=1&addressdetails=0&q=${encodeURIComponent(query)}`;
    const res = await fetchWithTimeout(url, 10000);
    if (!res.ok) throw new Error(`Geocoding service returned ${res.status}`);
    const [hit] = await res.json();
    if (!hit) return null;
    const out = { lat: +(+hit.lat).toFixed(5), lng: +(+hit.lon).toFixed(5), display: hit.display_name };
    cache.geo[key] = out; persist();
    return out;
  });
  nominatimQueue = job.catch(() => {});
  return job;
}

/* ---------------- OSRM ---------------- */
const rKey = (a, b) => `${a.lat.toFixed(4)},${a.lng.toFixed(4)}>${b.lat.toFixed(4)},${b.lng.toFixed(4)}`;
let osrmDownUntil = 0;

/**
 * Road distance/time from one origin to many destinations.
 * @param {{lat,lng}} origin
 * @param {{id,lat,lng}[]} dests
 * @returns {Promise<Record<string,{km,min,source}>>}
 */
export async function routesFrom(origin, dests) {
  const out = {};
  const missing = [];
  for (const d of dests) {
    const hit = cache.route[rKey(origin, d)];
    if (hit) out[d.id] = hit; else missing.push(d);
  }
  if (missing.length && Date.now() > osrmDownUntil) {
    try {
      for (let i = 0; i < missing.length; i += 80) {
        const chunk = missing.slice(i, i + 80);
        const coords = [origin, ...chunk].map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
        const url = `${config.osrmUrl}/table/v1/driving/${coords}?sources=0&annotations=distance,duration`;
        const res = await fetchWithTimeout(url, 9000);
        if (!res.ok) throw new Error(`OSRM ${res.status}`);
        const j = await res.json();
        if (j.code !== 'Ok') throw new Error(j.message || j.code);
        chunk.forEach((d, k) => {
          const dist = j.distances?.[0]?.[k + 1], dur = j.durations?.[0]?.[k + 1];
          if (dist == null || dur == null) return; // unroutable, falls back below
          const r = { km: +(dist / 1000).toFixed(1), min: Math.max(1, Math.round(dur / 60)), source: 'osrm' };
          out[d.id] = r; cache.route[rKey(origin, d)] = r;
        });
      }
      persist();
    } catch (e) {
      console.warn('OSRM unavailable, using straight-line estimates:', e.message);
      osrmDownUntil = Date.now() + 5 * 60e3; // don't hammer it for 5 minutes
    }
  }
  for (const d of dests) if (!out[d.id]) out[d.id] = estimateRoute(origin, d);
  return out;
}
