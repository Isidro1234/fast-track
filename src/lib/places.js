// Where things are. The partner export only has ZIP codes, so pantries are placed at
// approximate ZIP centres (with a small per-partner offset so markers don't overlap).
// Unknown ZIPs are looked up with Nominatim (cached) by the caller.
import { config } from '../config.js';

export const FOOD_BANK = {
  name: config.foodBankName,
  lat: config.foodBankLat,
  lng: config.foodBankLng,
};

/** Approximate centres of Montgomery County, TX area ZIP codes. */
export const ZIP_CENTERS = {
  '77301': [30.315, -95.452], '77302': [30.232, -95.355], '77303': [30.383, -95.383], '77304': [30.330, -95.520],
  '77306': [30.290, -95.310], '77316': [30.330, -95.670], '77318': [30.440, -95.545], '77354': [30.230, -95.665],
  '77355': [30.170, -95.750], '77356': [30.430, -95.655], '77362': [30.160, -95.680], '77365': [30.110, -95.270],
  '77372': [30.200, -95.170], '77378': [30.440, -95.460], '77380': [30.140, -95.470], '77381': [30.172, -95.500],
  '77382': [30.210, -95.535], '77384': [30.232, -95.500], '77385': [30.190, -95.425], '77386': [30.110, -95.380],
  '77873': [30.540, -95.850],
};

/** Deterministic small offset (about ±1 km) from an id. */
export function jitter(id, spread = 0.018) {
  let h = 2166136261;
  for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return [((h & 0xffff) / 0xffff - 0.5) * spread, (((h >>> 16) & 0xffff) / 0xffff - 0.5) * spread];
}

/**
 * Coordinates for each partner. `lookup(zip)` resolves ZIPs not in the table (e.g. via Nominatim).
 * @returns {Promise<Record<string,{lat:number,lng:number,approx:boolean}>>}
 */
export async function locatePartners(partners, lookup = null) {
  const out = {};
  const unknown = new Map();
  for (const p of partners) {
    const c = ZIP_CENTERS[p.zip];
    if (c) { const [dy, dx] = jitter(p.id); out[p.id] = { lat: c[0] + dy, lng: c[1] + dx, approx: true }; }
    else unknown.set(p.zip, [...(unknown.get(p.zip) || []), p]);
  }
  for (const [zip, list] of unknown) {
    let hit = null;
    if (lookup && zip) { try { hit = await lookup(zip); } catch { hit = null; } }
    for (const p of list) {
      const [dy, dx] = jitter(p.id);
      out[p.id] = hit ? { lat: hit.lat + dy, lng: hit.lng + dx, approx: true } : { lat: FOOD_BANK.lat + dy * 3, lng: FOOD_BANK.lng + dx * 3, approx: true, unknown: true };
    }
  }
  return out;
}

export function haversineKm(a, b) {
  const R = 6371, r = (x) => (x * Math.PI) / 180;
  const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
