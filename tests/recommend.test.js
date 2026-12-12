import { describe, it, expect } from 'vitest';
import { assess, planAll, storageOk, clock, partnerOutlook, communitySnapshot, cautions } from '@/src/lib/recommend.js';

const ASOF = '2026-12-11';
const food = (o = {}) => ({ id: 'F', name: 'Bread Assorted', raw: 'BREAD ASST', category: 'Bakery', storage: 'Dry', lbs: 500, daysLeft: 3, expiresOn: '2026-12-14', tefap: false, estimated: false, pallets: [], ...o });
const partner = (id, o = {}) => ({ id, name: `Pantry ${id}`, type: 'Community pantry', town: 'Conroe', zip: '77301', cooler: true, freezer: true, sameDay: 'yes', familiesPerWeek: 40, upcoming: [], ...o });
const dist = (date, start = '10:00', households = 40) => ({ date, start, households, type: 'Pantry day' });
const route = (min, km = min / 2) => ({ min, km });

describe('clock', () => {
  it('turns minutes after the snapshot day into date + time', () => {
    expect(clock(ASOF, 9 * 60 + 45)).toEqual({ date: '2026-12-11', time: '09:45' });
    expect(clock(ASOF, 1440 + 30)).toEqual({ date: '2026-12-12', time: '00:30' });
  });
});

describe('assess', () => {
  it('needs a cooler for refrigerated and a freezer for frozen food', () => {
    expect(storageOk(food({ storage: 'Refrigerated' }), partner('A', { cooler: false }))).toBe(false);
    expect(storageOk(food({ storage: 'Frozen' }), partner('A', { freezer: false }))).toBe(false);
    expect(storageOk(food(), partner('A', { cooler: false, freezer: false }))).toBe(true);
    const a = assess(food({ storage: 'Frozen' }), partner('A', { freezer: false, upcoming: [dist('2026-12-12')] }), route(20), ASOF);
    expect(a.status).toBe('no-storage');
  });
  it('is ok with spare days, tight on the last day, and expires when the next hand-out is too late', () => {
    expect(assess(food(), partner('A', { upcoming: [dist('2026-12-12')] }), route(20), ASOF)).toMatchObject({ status: 'ok', marginDays: 2 });
    expect(assess(food(), partner('A', { upcoming: [dist('2026-12-14')] }), route(20), ASOF).status).toBe('tight');
    const late = assess(food(), partner('A', { upcoming: [dist('2026-12-16')] }), route(20), ASOF);
    expect(late.status).toBe('expires');
    expect(late.note).toMatch(/after it expires/);
  });
  it('skips a same-day distribution that starts before the truck arrives', () => {
    // leaves 09:00, 90 min drive → arrives 10:30, distribution at 10:00 is missed
    const a = assess(food(), partner('A', { upcoming: [dist(ASOF, '10:00'), dist('2026-12-13', '10:00')] }), route(90), ASOF);
    expect(a.distribution.date).toBe('2026-12-13');
  });
  it('never routes past-date food', () => {
    expect(assess(food({ daysLeft: -1, expiresOn: '2026-12-10' }), partner('A', { upcoming: [dist('2026-12-12')] }), route(5), ASOF).status).toBe('expired');
  });
});

describe('planAll', () => {
  it('prefers sooner hand-outs and shorter drives, and splits by household capacity', () => {
    const partners = [
      partner('FAR', { upcoming: [dist('2026-12-12', '10:00', 40)] }),
      partner('NEAR', { upcoming: [dist('2026-12-12', '10:00', 8)] }), // 8 × 25 = 200 lb room
    ];
    const plans = planAll([food({ lbs: 500 })], partners, { FAR: route(60), NEAR: route(10) }, ASOF);
    const p = plans.F;
    expect(p.action).toBe('route');
    expect(p.allocations.map((a) => [a.partnerId, a.lbs])).toEqual([['NEAR', 200], ['FAR', 300]]);
  });
  it('gives urgent food first claim on capacity', () => {
    const partners = [partner('A', { upcoming: [dist('2026-12-12', '10:00', 10)] })]; // 250 lb
    const plans = planAll([food({ id: 'LATER', daysLeft: 5, expiresOn: '2026-12-16', lbs: 250 }), food({ id: 'SOON', daysLeft: 1, expiresOn: '2026-12-12', lbs: 250 })], partners, { A: route(10) }, ASOF);
    expect(plans.SOON.allocations).toHaveLength(1);
    expect(plans.LATER.allocations).toHaveLength(0);
  });
  it('offers food that can’t reach a distribution same-day to pantries near the food bank', () => {
    const partners = [
      partner('NEAR', { sameDay: 'call first', upcoming: [] }),
      partner('FARAWAY', { sameDay: 'yes', upcoming: [] }),
      partner('NOPE', { sameDay: 'no', upcoming: [] }),
    ];
    const plans = planAll([food({ daysLeft: 1, expiresOn: '2026-12-12', lbs: 150 })], partners, { NEAR: route(12, 6), FARAWAY: route(60, 40), NOPE: route(5, 2) }, ASOF);
    expect(plans.F.action).toBe('nearby');
    expect(plans.F.nearby.map((n) => n.partnerId)).toEqual(['NEAR']);
    expect(plans.F.nearby[0].callFirst).toBe(true);
  });
  it('recommends fertilizer when nobody can take it before it expires', () => {
    const plans = planAll([food({ name: 'Bananas', raw: 'BANANAS', category: 'Produce', daysLeft: 0, expiresOn: ASOF })], [partner('A', { sameDay: 'no' })], { A: route(10, 5) }, ASOF);
    expect(plans.F.action).toBe('fertilizer');
    expect(plans.F.fertilizer.id).toBe('banana');
  });
  it('sends past-date food to a staff food-safety review with a compost method', () => {
    const plans = planAll([food({ category: 'Meat / protein', name: 'Pork Loin', raw: 'PORK LOIN FRZ', storage: 'Frozen', daysLeft: -2, expiresOn: '2026-12-09' })], [partner('A', { upcoming: [dist('2026-12-12')] })], { A: route(10) }, ASOF);
    expect(plans.F.action).toBe('review');
    expect(plans.F.allocations).toHaveLength(0);
    expect(plans.F.fertilizer.id).toBe('bokashi');
  });
  it('excludes partners that refuse same-day offers for food with ≤2 days left', () => {
    const plans = planAll([food({ daysLeft: 2, expiresOn: '2026-12-13' })], [partner('A', { sameDay: 'no', upcoming: [dist('2026-12-12')] })], { A: route(10) }, ASOF);
    expect(plans.F.candidates).toHaveLength(0);
  });
  it('keeps long-life food on the shelf', () => {
    const plans = planAll([food({ name: 'Rice', daysLeft: 200, expiresOn: '2027-06-29' })], [partner('A', { upcoming: [dist('2026-12-12')] })], { A: route(10) }, ASOF);
    expect(plans.F.action).toBe('hold');
    expect(plans.F.summary).toMatch(/Not urgent/);
  });
  it('works without travel times (estimates arrival at 30 min)', () => {
    const plans = planAll([food()], [partner('A', { upcoming: [dist('2026-12-12')] })], {}, ASOF);
    expect(plans.F.allocations[0].travelMin).toBeNull();
    expect(plans.F.action).toBe('route');
  });
});

describe('cautions', () => {
  it('warns about TEFAP rules, estimated shelf life and unsorted pallets', () => {
    const c = cautions(food({ tefap: true, estimated: true, category: 'Unsorted' }));
    expect(c.join(' ')).toMatch(/TEFAP/);
    expect(c.join(' ')).toMatch(/estimate/);
    expect(c.join(' ')).toMatch(/Unsorted/);
  });
});

describe('partnerOutlook + communitySnapshot', () => {
  const partners = [partner('A', { upcoming: [dist('2026-12-12', '10:00', 20)] }), partner('B', { cooler: false, upcoming: [dist('2026-12-12')] })];
  const foods = [food(), food({ id: 'M', name: 'Milk', raw: 'MILK', category: 'Dairy', storage: 'Refrigerated', daysLeft: 4, expiresOn: '2026-12-15' })];
  const routes = { A: route(10), B: route(20) };
  const plans = planAll(foods, partners, routes, ASOF);

  it('describes what a pantry needs and whether each food lasts the trip', () => {
    const o = partnerOutlook(partners[1], foods, plans, routes.B, ASOF);
    expect(o.needLbs).toBe(40 * 25);
    expect(o.needs.join(' ')).toMatch(/Can store: Dry, Frozen\./);
    expect(o.outlook.find((x) => x.food.id === 'M').status).toBe('no-storage');
    expect(partnerOutlook(partners[0], foods, plans, routes.A, ASOF).assigned.length).toBeGreaterThan(0);
  });
  it('publishes only pantries with allocated food and no internal fields', () => {
    const coords = { A: { lat: 30.3, lng: -95.4 }, B: { lat: 30.2, lng: -95.5 } };
    const snap = communitySnapshot(foods, partners, { F: plans.F }, coords, ASOF);
    expect(snap.pantries.map((p) => p.id)).toEqual(['A']);
    expect(snap.pantries[0].foods[0]).toEqual(expect.objectContaining({ name: 'Bread Assorted', until: '2026-12-14', sameDay: false }));
    expect(snap.pantries[0].foods[0]).not.toHaveProperty('lbs');
  });
});
