import { describe, it, expect, beforeEach, vi } from 'vitest';

let geo;
beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  geo = await import('@/src/geo.js');
});

const okJson = (data) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) });

describe('haversine and estimates', () => {
  it('computes great-circle distance', () => {
    // Houston to Dallas is about 362 km in a straight line
    const km = geo.haversineKm({ lat: 29.7604, lng: -95.3698 }, { lat: 32.7767, lng: -96.797 });
    expect(km).toBeGreaterThan(355);
    expect(km).toBeLessThan(370);
  });

  it('estimates road distance with a 1.3 factor', () => {
    const a = { lat: 30, lng: -95 }, b = { lat: 30.1, lng: -95 };
    const r = geo.estimateRoute(a, b);
    expect(r.source).toBe('estimate');
    expect(r.km).toBeCloseTo(geo.haversineKm(a, b) * 1.3, 0);
    expect(r.min).toBeGreaterThan(3);
  });
});

describe('routesFrom (OSRM)', () => {
  const origin = { lat: 30.2, lng: -95.4 };
  const dests = [{ id: 'a', lat: 30.3, lng: -95.4 }, { id: 'b', lat: 30.1, lng: -95.5 }];

  it('uses one OSRM table request and caches the result', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      okJson({ code: 'Ok', distances: [[0, 12345, 6789]], durations: [[0, 900, 600]] }));
    const r = await geo.routesFrom(origin, dests);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/table/v1/driving/');
    expect(r.a).toEqual({ km: 12.3, min: 15, source: 'osrm' });
    expect(r.b).toEqual({ km: 6.8, min: 10, source: 'osrm' });

    await geo.routesFrom(origin, dests);
    expect(fetchMock).toHaveBeenCalledTimes(1); // served from cache
  });

  it('falls back to estimates when OSRM fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await geo.routesFrom(origin, dests);
    expect(r.a.source).toBe('estimate');
    expect(r.b.source).toBe('estimate');
  });

  it('falls back per destination when OSRM cannot route it', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => okJson({ code: 'Ok', distances: [[0, 1000, null]], durations: [[0, 60, null]] }));
    const r = await geo.routesFrom(origin, dests);
    expect(r.a.source).toBe('osrm');
    expect(r.b.source).toBe('estimate');
  });
});

describe('geocode (Nominatim)', () => {
  it('returns coordinates and caches by address', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      okJson([{ lat: '30.3119', lon: '-95.4561', display_name: 'Conroe, Texas' }]));
    const g = await geo.geocode('Conroe, TX');
    expect(g).toEqual({ lat: 30.3119, lng: -95.4561, display: 'Conroe, Texas' });
    expect(await geo.geocode('  conroe, tx ')).toEqual(g);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns null when nothing is found, and for empty input', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => okJson([]));
    expect(await geo.geocode('nowhere at all')).toBeNull();
    expect(await geo.geocode('   ')).toBeNull();
  });
});
