import { describe, it, expect } from 'vitest';
import { parseCSV, detectKind, inferAsOf, normalizeFoods, normalizePartners, addDays, diffDays, titleCase } from '@/src/lib/exports.js';

const INV_HEAD = 'pallet_id,item_code,item_description,category,storage,source,received_date,donation_date_on_record,sorted_on,date_on_label,est_days_left,est_basis,cases_on_hand,lbs,location,posted_to_portal,cases_on_open_orders';
const inv = (rows) => parseCSV([INV_HEAD, ...rows].join('\n'));

describe('parseCSV', () => {
  it('handles quotes, escaped quotes, commas and CRLF', () => {
    const rows = parseCSV('a,b,c\r\n1,"x, y","say ""hi"""\r\n2,,\r\n');
    expect(rows).toEqual([{ a: '1', b: 'x, y', c: 'say "hi"' }, { a: '2', b: '', c: '' }]);
  });
  it('strips a BOM and ignores blank lines', () => {
    expect(parseCSV('﻿id\n\n7\n')).toEqual([{ id: '7' }]);
  });
  it('returns [] for empty input', () => { expect(parseCSV('')).toEqual([]); });
});

describe('detectKind', () => {
  it('recognises each export by its columns', () => {
    expect(detectKind(inv(['P1,X,BREAD,Bakery,Dry,Retail,2026-12-10,,,,1,label,10,100,A,yes,0']))).toBe('inventory');
    expect(detectKind(parseCSV('partner_id,label,zip,has_cooler,has_freezer\nP-1,A,77301,yes,no'))).toBe('partners');
    expect(detectKind(parseCSV('date,partner_id,start_time,cancelled\n2026-12-11,P-1,09:00,no'))).toBe('calendar');
    expect(detectKind(parseCSV('pickup_date,store_id,pounds\n2026-12-11,S1,10'))).toBe('pickups');
    expect(detectKind(parseCSV('foo,bar\n1,2'))).toBeNull();
  });
});

describe('dates', () => {
  it('adds and diffs ISO days across month ends', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(diffDays('2027-01-02', '2026-12-30')).toBe(3);
  });
  it('infers the snapshot date from the latest received date', () => {
    expect(inferAsOf([{ received_date: '2026-12-05' }, { received_date: '2026-12-11' }], [{ date: '2026-12-11' }])).toBe('2026-12-11');
    expect(inferAsOf([{ received_date: '2026-12-05' }], [{ date: '2026-12-08' }])).toBe('2026-12-08');
  });
});

describe('normalizeFoods', () => {
  const rows = inv([
    'P1,B1,BREAD ASST,Bakery,Dry,Retail rescue,2026-12-10,,,,1,category shelf life (our estimate),50,1000,A,yes,10',
    'P2,B1,BREAD ASST,Bakery,Dry,Retail rescue,2026-12-10,,,,1,category shelf life (our estimate),10,200,A,yes,0',
    'P3,B1,BREAD ASST,Bakery,Dry,Retail rescue,2026-12-10,,,,-3,label,10,200,A,yes,0',
    'P4,T1,TEFAP CHEESE LOAF 2#,Dairy,Refrigerated,TEFAP / USDA,2026-12-01,,,,20,label,10,400,C,yes,0',
    'P5,N1,DIAPERS ASST,Non-food / mixed goods,Dry,Food drive,2026-12-01,,,,,n/a,5,50,D,no,0',
    'P6,M1,MILK 1 GAL ASST,Dairy,Refrigerated,Retail,2026-12-10,,,,2,label,10,300,C,yes,10',
  ]);
  const foods = normalizeFoods(rows, '2026-12-11');
  it('skips non-food and fully-ordered pallets', () => {
    expect(foods.find((f) => /DIAPER/.test(f.raw))).toBeUndefined();
    expect(foods.find((f) => /MILK/.test(f.raw))).toBeUndefined();
  });
  it('groups pallets of the same item and expiry, subtracting open orders', () => {
    const bread = foods.find((f) => f.id === 'B1@1');
    expect(bread.pallets).toHaveLength(2);
    expect(bread.lbs).toBe(800 + 200);
    expect(bread.expiresOn).toBe('2026-12-12');
    expect(bread.estimated).toBe(true);
  });
  it('keeps past-date pallets separate and sorts most urgent first', () => {
    expect(foods[0].id).toBe('B1@-3');
    expect(foods[0].daysLeft).toBe(-3);
  });
  it('flags TEFAP food and tidies names', () => {
    const cheese = foods.find((f) => f.code === 'T1');
    expect(cheese.tefap).toBe(true);
    expect(cheese.name).toBe('TEFAP Cheese Loaf 2#');
    expect(titleCase('FRZ VEG ASST')).toBe('Frozen Veg Assorted');
  });
});

describe('normalizePartners', () => {
  it('keeps only upcoming, non-cancelled distributions in time order', () => {
    const partners = parseCSV('partner_id,label,type,zip,town,gets_food_by,families_per_week,has_cooler,has_freezer,cold_storage_pallets,dry_storage_pallets,can_take_same_day_offer\nP-1,Hope Pantry,Church pantry,77301,Conroe,Delivery,80,yes,no,1,3,call first');
    const cal = parseCSV('date,weekday,partner_id,distribution_type,zip,start_time,food_drop_time,expected_households,pallets_planned,cancelled,cancel_reason\n2026-12-15,Tue,P-1,Pantry day,77301,10:00,,40,,no,\n2026-12-12,Sat,P-1,Pantry day,77301,09:00,,30,,yes,Holiday\n2026-12-10,Thu,P-1,Pantry day,77301,09:00,,30,,no,\n2026-12-13,Sun,P-1,Pantry day,77301,16:00,,20,,no,');
    const [p] = normalizePartners(partners, cal, '2026-12-11');
    expect(p).toMatchObject({ id: 'P-1', name: 'Hope Pantry', cooler: true, freezer: false, sameDay: 'call first', familiesPerWeek: 80 });
    expect(p.upcoming.map((d) => d.date)).toEqual(['2026-12-13', '2026-12-15']);
    expect(p.upcoming[0]).toMatchObject({ start: '16:00', households: 20 });
  });
});
