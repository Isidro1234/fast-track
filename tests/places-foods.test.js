import { describe, it, expect, vi } from 'vitest';
import { jitter, locatePartners, ZIP_CENTERS, haversineKm } from '@/src/lib/places.js';
import { foodKind, fertilizerFor } from '@/src/lib/foods.js';

describe('places', () => {
  it('jitter is deterministic and small', () => {
    expect(jitter('P-001')).toEqual(jitter('P-001'));
    expect(jitter('P-001')).not.toEqual(jitter('P-002'));
    for (const v of jitter('P-xyz')) expect(Math.abs(v)).toBeLessThanOrEqual(0.009);
  });
  it('places known ZIPs from the table and looks up unknown ZIPs once per ZIP', async () => {
    const lookup = vi.fn(async () => ({ lat: 31, lng: -96 }));
    const out = await locatePartners([{ id: 'A', zip: '77301' }, { id: 'B', zip: '99999' }, { id: 'C', zip: '99999' }], lookup);
    expect(Math.abs(out.A.lat - ZIP_CENTERS['77301'][0])).toBeLessThan(0.01);
    expect(Math.abs(out.B.lat - 31)).toBeLessThan(0.01);
    expect(lookup).toHaveBeenCalledTimes(1);
  });
  it('falls back near the food bank if a lookup fails', async () => {
    const out = await locatePartners([{ id: 'X', zip: '00000' }], async () => { throw new Error('down'); });
    expect(out.X.unknown).toBe(true);
  });
  it('haversine is about right', () => {
    expect(haversineKm({ lat: 30, lng: -95 }, { lat: 31, lng: -95 })).toBeCloseTo(111.2, 0);
  });
});

describe('foods', () => {
  it('picks a 3D model kind from the description or category', () => {
    expect(foodKind({ raw: 'BANANAS', category: 'Produce' }).kind).toBe('banana');
    expect(foodKind({ raw: 'TEFAP GREEN BEANS CAN', category: 'Dry grocery' }).kind).toBe('can');
    expect(foodKind({ raw: 'MILK 1 GAL ASST', category: 'Dairy' }).kind).toBe('milk');
    expect(foodKind({ raw: 'TEFAP CHIX LEG QTR 40#', category: 'Meat / protein' }).kind).toBe('meat');
    expect(foodKind({ raw: 'UNSORTED RETAIL PALLET', category: 'Unsorted' }).kind).toBe('box');
  });
  it('maps export categories to a fertilizer method', () => {
    expect(fertilizerFor({ name: 'Eggs', raw: 'EGGS 15 DZ', category: 'Dairy' }).id).toBe('eggshell');
    expect(fertilizerFor({ name: 'Yogurt', raw: 'YOGURT', category: 'Dairy' }).id).toBe('bokashi');
    expect(fertilizerFor({ name: 'Cabbage', raw: 'CABBAGE', category: 'Produce' }).id).toBe('trench');
    expect(fertilizerFor({ name: 'Bread', raw: 'BREAD ASST', category: 'Bakery' }).id).toBe('compost');
  });
});
