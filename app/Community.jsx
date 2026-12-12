'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Header from './components/Header';
import Map3D from './components/Map3D';
import FoodThumb from './components/FoodThumb';
import { config } from '@/src/config.js';
import { FOOD_BANK, haversineKm } from '@/src/lib/places.js';
import { foodKind } from '@/src/lib/foods.js';
import { fmtDate, fmtTime } from '@/src/lib/format.js';

const HERO_FOODS = [
  { name: 'Apples', category: 'Produce' }, { name: 'Bread', category: 'Bakery' }, { name: 'Milk', category: 'Dairy' },
  { name: 'Carrots', category: 'Produce' }, { name: 'Bananas', category: 'Produce' }, { name: 'Cheese', category: 'Dairy' },
];
const MAX_KM = 40;

export default function Community() {
  const [snap, setSnap] = useState(null);
  const [query, setQuery] = useState('');
  const [me, setMe] = useState(null);
  const [status, setStatus] = useState('');
  const [map, setMap] = useState(null);
  const [sel, setSel] = useState(null);

  useEffect(() => {
    let live = true;
    fetch('/api/snapshot').then((r) => r.json()).catch(() => null).then((s) => {
      if (!live) return;
      if (s?.pantries?.length) { setSnap(s); return; }
      try { const local = JSON.parse(localStorage.getItem('fasttrack_snapshot_v2')); setSnap(local?.pantries?.length ? local : s || { pantries: [] }); } catch { setSnap(s || { pantries: [] }); }
    });
    return () => { live = false; };
  }, []);

  const pantries = useMemo(() => {
    const list = (snap?.pantries || []).map((p) => ({ ...p, km: me ? haversineKm(me, p) : null }));
    return me ? list.filter((p) => p.km <= MAX_KM).sort((a, b) => a.km - b.km) : list;
  }, [snap, me]);

  const find = async (e) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setStatus('Finding that place…');
    try {
      const { geocode } = await import('@/src/geo.js');
      const hit = await geocode(/\d{5}|,/.test(q) ? q : `${q}, Montgomery County, Texas`);
      if (!hit) { setStatus('We couldn’t find that place. Try a town or ZIP code, e.g. “Conroe” or “77301”.'); return; }
      setMe({ lat: hit.lat, lng: hit.lng, label: q }); setStatus('');
    } catch { setStatus('The place search isn’t answering right now. Try again in a moment, or use your location.'); }
  };
  const locate = () => {
    if (!navigator.geolocation) { setStatus('Your browser can’t share its location.'); return; }
    setStatus('Asking your browser for your location…');
    navigator.geolocation.getCurrentPosition(
      (p) => { setMe({ lat: p.coords.latitude, lng: p.coords.longitude, label: 'your location' }); setStatus(''); },
      () => setStatus('Location was not shared. Type a town or ZIP code instead.'),
      { timeout: 10000, maximumAge: 300000 },
    );
  };

  useEffect(() => {
    if (!map) return;
    map.setFoodBank(snap?.foodBank || FOOD_BANK);
    map.setPantries(pantries.map((p) => ({
      id: p.id, lat: p.lat, lng: p.lng, name: p.name,
      sub: `${p.foods.length} food${p.foods.length === 1 ? '' : 's'} to pick up${p.km != null ? ` · ${p.km.toFixed(1)} km away` : ''}`,
      status: 'fresh', kinds: [...new Set(p.foods.map((f) => foodKind(f).kind))],
    })));
    map.select(sel);
    map.setUser(me);
    if (me) map.setRoutes(pantries.slice(0, 3).map((p) => ({ lat: p.lat, lng: p.lng, kind: foodKind(p.foods[0] || {}).kind, color: 0x2f7d4f })), me);
    else map.setRoutes([]);
  }, [map, snap, pantries, me, sel]);

  useEffect(() => {
    if (!map) return;
    if (me) map.fitTo([me, ...pantries.slice(0, 4)], 1.6);
    else if (pantries.length) map.fitTo([snap?.foodBank || FOOD_BANK, ...pantries], 1.6);
    else map.flyTo(snap?.foodBank || FOOD_BANK, 45);
  }, [map, me, pantries]);

  const onPick = useCallback((p) => {
    if (p?.type !== 'pantry') return;
    setSel(p.id);
    document.getElementById(`pantry-${p.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);
  const focus = (p) => { setSel(p.id); map?.flyTo(p, 10); };

  const totalFoods = pantries.reduce((s, p) => s + p.foods.length, 0);
  const soonest = pantries.map((p) => p.next?.date).filter(Boolean).sort()[0];

  return (
    <div className="community theme-warm">
      <Header variant="warm" active="community" />

      <section className="hero">
        <div className="hero-text">
          <p className="eyebrow">Free food, close to home</p>
          <h1>Fresh food near you,<br />ready to be picked up.</h1>
          <p className="lead">Local pantries get near-date food from {FOOD_BANK.name}. Enter where you are to see which ones have food to hand out, and when.</p>
          <form className="search" onSubmit={find} role="search">
            <label htmlFor="where" className="sr-only">Your town, ZIP code or address</label>
            <input id="where" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Town, ZIP code or address" autoComplete="postal-code" />
            <button className="btn btn-olive" type="submit">Find food</button>
            <button className="btn btn-outline" type="button" onClick={locate}>📍 Use my location</button>
          </form>
          {status && <p className="status" role="status">{status}</p>}
          <p className="fineprint">Your location stays in your browser. Only the text you type is sent to OpenStreetMap’s place search.</p>
        </div>
        <div className="hero-art" aria-hidden="true">
          {HERO_FOODS.map((f, i) => <span key={f.name} className={`float f${i}`}><FoodThumb food={f} size={i % 2 ? 84 : 110} /></span>)}
        </div>
      </section>

      <section className="stats" aria-label="Right now">
        <div className="kpi"><span className="kpi-label">Pantries with food</span><span className="kpi-value">{pantries.length}</span><span className="kpi-chip">{me ? `within ${MAX_KM} km` : 'in the county'}</span></div>
        <div className="kpi"><span className="kpi-label">Foods to pick up</span><span className="kpi-value">{totalFoods}</span><span className="kpi-chip">fresh &amp; near-date</span></div>
        <div className="kpi"><span className="kpi-label">Next hand-out</span><span className="kpi-value kpi-value-sm">{soonest ? fmtDate(soonest) : '—'}</span><span className="kpi-chip">{snap?.publishedAt ? `updated ${new Date(snap.publishedAt).toLocaleDateString()}` : 'not published yet'}</span></div>
      </section>

      <section className="finder">
        <div className="finder-map">
          <Map3D theme="warm" center={FOOD_BANK} tileUrl={config.tileUrl} onPick={onPick} onReady={setMap}
            label="3D map of nearby pantries with food to pick up. The same pantries are listed beside the map." />
        </div>
        <div className="finder-list">
          <h2>{me ? `Near ${me.label}` : 'Pantries with food to pick up'}</h2>
          {snap === null && <p className="muted">Loading…</p>}
          {snap && !pantries.length && (
            <div className="empty-card">
              <p><b>{snap.pantries?.length ? 'No pantries with food within reach of that place.' : 'Nothing has been published yet.'}</b></p>
              <p className="muted">{snap.pantries?.length ? 'Try a nearby town.' : 'The food bank publishes pick-up information after staff confirm where food goes. Check back soon.'}</p>
            </div>
          )}
          <ul className="pantry-list">
            {pantries.map((p) => (
              <li key={p.id} id={`pantry-${p.id}`}>
                <article className={`pantry-card ${sel === p.id ? 'sel' : ''}`}>
                  <header>
                    <div>
                      <h3><button className="link" onClick={() => focus(p)}>{p.name}</button></h3>
                      <p className="muted">{p.type} · {p.town} {p.zip}</p>
                    </div>
                    {p.km != null && <span className="dist">{p.km.toFixed(1)} km</span>}
                  </header>
                  {p.next && <p className="when">🗓 Next hand-out <b>{fmtDate(p.next.date)}</b> at <b>{fmtTime(p.next.start)}</b> <span className="muted">({p.next.type})</span></p>}
                  <ul className="food-chips">
                    {p.foods.slice(0, 8).map((f, i) => (
                      <li key={`${f.name}${i}`} className="food-chip">
                        <FoodThumb food={f} size={34} />
                        <span><b>{f.name}</b><small>{f.sameDay ? 'Today, while it lasts' : `Good until ${fmtDate(f.until)}`}</small></span>
                      </li>
                    ))}
                  </ul>
                  {me && <a className="btn btn-outline btn-sm" target="_blank" rel="noreferrer"
                    href={`https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${me.lat.toFixed(4)}%2C${me.lng.toFixed(4)}%3B${p.lat}%2C${p.lng}`}>Directions ↗</a>}
                </article>
              </li>
            ))}
          </ul>
          <p className="fineprint">Locations are approximate (by ZIP code). Call the pantry before you go; food goes quickly.</p>
        </div>
      </section>
    </div>
  );
}
