'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Header from '../components/Header';
import Map3D from '../components/Map3D';
import FoodThumb from '../components/FoodThumb';
import { config } from '@/src/config.js';
import { FOOD_BANK } from '@/src/lib/places.js';
import { EXPORT_KINDS } from '@/src/lib/exports.js';
import { readExportFiles, buildModel, isReady, READY_KINDS } from '@/src/lib/pipeline.js';
import { partnerOutlook, communitySnapshot } from '@/src/lib/recommend.js';
import { aiRank } from '@/src/lib/ai.js';
import { foodKind, STORAGE_ICON } from '@/src/lib/foods.js';
import { fmtDate, fmtTime, fmtMin, fmtLbs, fmtDaysLeft, band, ACTION_LABEL, STATUS_LABEL } from '@/src/lib/format.js';
const STATUS_COLORS = { ok: 0x5fe0b5, tight: 0xf5b44a }; // same as src/three/scene.js (kept here so three.js loads lazily)

const EXPORTS_KEY = 'fasttrack_exports_v2';
const CONFIRM_KEY = 'fasttrack_confirmed_v2';
const SAMPLE_FILES = ['p1_inventory_on_hand.csv', 'shared_partners.csv', 'shared_distribution_calendar.csv', 'p1_store_pickups_week.csv'];
const FILTERS = [['urgent', 'Urgent'], ['all', 'All food'], ['cold', 'Cold chain'], ['fallback', 'Needs a fallback']];
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full: ignore */ } };

export default function Console() {
  const [exp, setExp] = useState({});
  const [unknownFiles, setUnknownFiles] = useState([]);
  const [model, setModel] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('urgent');
  const [sel, setSel] = useState(null); // {type:'food'|'pantry', id}
  const [ai, setAi] = useState({});
  const [confirmed, setConfirmed] = useState({});
  const [hasSample, setHasSample] = useState(false);
  const [published, setPublished] = useState(null);
  const [map, setMap] = useState(null);
  const [drag, setDrag] = useState(false);
  const fileInput = useRef(null);

  /* restore last session's exports + confirmations */
  useEffect(() => {
    const saved = load(EXPORTS_KEY, null);
    if (saved) readExportFiles(Object.entries(saved).map(([name, content]) => ({ name, content }))).then(({ found }) => setExp(found));
    setConfirmed(load(CONFIRM_KEY, {}));
    fetch('/sample/shared_partners.csv', { method: 'HEAD' }).then((r) => setHasSample(r.ok)).catch(() => {});
  }, []);

  /* build the model whenever the three required exports are present */
  useEffect(() => {
    if (!isReady(exp)) { setModel(null); return; }
    let live = true;
    setBusy('Placing pantries and measuring drive times…'); setError('');
    import('@/src/geo.js').then(({ routesFrom, geocode }) => buildModel(exp, { routesFrom, geocode }))
      .then((m) => { if (live) { setModel(m); setBusy(''); } })
      .catch((e) => { if (live) { setError(`Couldn’t read the exports: ${e.message}`); setBusy(''); } });
    return () => { live = false; };
  }, [exp]);

  const addFiles = useCallback(async (files) => {
    const list = [...files].filter((f) => /\.csv$/i.test(f.name) || f.type === 'text/csv');
    if (!list.length) { setError('Add the CSV exports (inventory, partners, distribution calendar).'); return; }
    setBusy('Reading exports…');
    const { found, unknown } = await readExportFiles(list);
    setUnknownFiles(unknown);
    setExp((prev) => {
      const next = { ...prev, ...found };
      const keep = {};
      for (const k of READY_KINDS) if (next[k]) keep[next[k].name] = next[k].text;
      save(EXPORTS_KEY, keep);
      return next;
    });
    setBusy('');
  }, []);

  const loadSample = async () => {
    setBusy('Loading sample exports…');
    const files = await Promise.all(SAMPLE_FILES.map(async (name) => ({ name, content: await (await fetch(`/sample/${name}`)).text() })));
    await addFiles(files.map((f) => ({ ...f, text: async () => f.content })));
  };
  // /foodbank?sample=1 loads the sample exports straight away (handy for demos).
  useEffect(() => {
    if (hasSample && new URLSearchParams(location.search).has('sample')) loadSample();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasSample]);
  const clearAll = () => { setExp({}); setModel(null); setSel(null); save(EXPORTS_KEY, null); };

  const partnersById = useMemo(() => Object.fromEntries((model?.partners || []).map((p) => [p.id, p])), [model]);
  const foodsById = useMemo(() => Object.fromEntries((model?.foods || []).map((f) => [f.id, f])), [model]);
  const confirmKey = (id) => `${model?.asOf}|${id}`;

  const shown = useMemo(() => {
    const foods = model?.foods || [];
    const plans = model?.plans || {};
    if (filter === 'urgent') return foods.filter((f) => f.daysLeft <= 3).sort((a, b) => (a.daysLeft < 0) - (b.daysLeft < 0) || a.daysLeft - b.daysLeft);
    if (filter === 'cold') return foods.filter((f) => f.storage !== 'Dry');
    if (filter === 'fallback') return foods.filter((f) => /nearby|fertilizer|review/.test(plans[f.id]?.action));
    return foods;
  }, [model, filter]);

  const kpis = useMemo(() => {
    if (!model) return null;
    const plans = Object.values(model.plans);
    const urgent = model.foods.filter((f) => f.daysLeft >= 0 && f.daysLeft <= 3);
    const placed = plans.reduce((s, p) => s + p.allocations.reduce((a, x) => a + x.lbs, 0), 0);
    return {
      urgentLbs: urgent.reduce((s, f) => s + f.lbs, 0), urgentCount: urgent.length,
      placed, partners: new Set(plans.flatMap((p) => p.allocations.map((a) => a.partnerId))).size,
      fallback: plans.filter((p) => /nearby|fertilizer|review/.test(p.action)).length,
      confirmed: Object.keys(confirmed).filter((k) => k.startsWith(`${model.asOf}|`)).length,
    };
  }, [model, confirmed]);

  /* AI second opinion for the selected food */
  const selFood = sel?.type === 'food' ? foodsById[sel.id] : null;
  const selPartner = sel?.type === 'pantry' ? partnersById[sel.id] : null;
  useEffect(() => {
    if (!selFood || !model || ai[selFood.id] !== undefined) return;
    const plan = model.plans[selFood.id];
    if (!plan.candidates.length) { setAi((a) => ({ ...a, [selFood.id]: null })); return; }
    setAi((a) => ({ ...a, [selFood.id]: 'loading' }));
    aiRank(selFood, plan, partnersById).then((r) => setAi((a) => ({ ...a, [selFood.id]: r })));
  }, [selFood, model, ai, partnersById]);

  /* draw the map */
  useEffect(() => {
    if (!map) return;
    map.setFoodBank(FOOD_BANK);
    if (!model) { map.setPantries([]); map.setRoutes([]); return; }
    const plans = model.plans;
    const kindsFor = new Map();
    for (const f of model.foods) for (const a of [...plans[f.id].allocations, ...plans[f.id].nearby]) {
      const list = kindsFor.get(a.partnerId) || []; const k = foodKind(f).kind;
      if (!list.includes(k)) list.push(k); kindsFor.set(a.partnerId, list);
    }
    const plan = selFood ? plans[selFood.id] : null;
    const statusFor = (p) => {
      if (plan) {
        if (plan.allocations.some((a) => a.partnerId === p.id)) return 'ok';
        if (plan.nearby.some((a) => a.partnerId === p.id)) return 'tight';
        const s = plan.assessments.find((a) => a.partnerId === p.id)?.status;
        return s === 'expires' ? 'expires' : 'idle';
      }
      return kindsFor.has(p.id) ? 'ok' : 'idle';
    };
    map.setPantries(model.partners.map((p) => ({
      id: p.id, ...model.coords[p.id], name: p.name,
      sub: `${p.type} · ${p.town} · ${fmtMin(model.routes[p.id]?.min)} drive`,
      status: statusFor(p), kinds: kindsFor.get(p.id) || [],
    })));
    if (plan) {
      const kind = foodKind(selFood).kind;
      map.setRoutes([
        ...plan.allocations.map((a) => ({ ...model.coords[a.partnerId], kind, color: STATUS_COLORS.ok })),
        ...plan.nearby.map((a) => ({ ...model.coords[a.partnerId], kind, color: STATUS_COLORS.tight })),
      ]);
      map.select(null);
    } else if (selPartner) {
      map.setRoutes([{ ...model.coords[selPartner.id], kind: (kindsFor.get(selPartner.id) || ['box'])[0] }]);
      map.select(selPartner.id);
    } else { map.setRoutes([]); map.select(null); }
  }, [map, model, selFood, selPartner]);

  /* camera */
  useEffect(() => {
    if (!map || !model) return;
    if (selPartner) map.flyTo(model.coords[selPartner.id], 14);
    else if (selFood) {
      const plan = model.plans[selFood.id];
      const pts = [FOOD_BANK, ...[...plan.allocations, ...plan.nearby].map((a) => model.coords[a.partnerId])];
      if (pts.length > 1) map.fitTo(pts); else map.flyTo(FOOD_BANK, 20);
    } else map.fitTo([FOOD_BANK, ...Object.values(model.coords)], 1.05);
  }, [map, model, selFood, selPartner]);

  const onPick = useCallback((p) => {
    if (!p) return;
    if (p.type === 'pantry') setSel({ type: 'pantry', id: p.id });
    else if (p.type === 'foodbank') setSel(null);
  }, []);

  const toggleConfirm = (food, plan) => {
    const key = confirmKey(food.id);
    setConfirmed((c) => {
      const next = { ...c };
      if (next[key]) delete next[key];
      else next[key] = { at: new Date().toISOString(), partnerIds: [...plan.allocations, ...plan.nearby].map((a) => a.partnerId) };
      save(CONFIRM_KEY, next);
      return next;
    });
  };

  const publish = async () => {
    const confirmedPlans = Object.fromEntries(Object.entries(model.plans).filter(([id]) => confirmed[confirmKey(id)]));
    const snap = communitySnapshot(model.foods, model.partners, confirmedPlans, model.coords, model.asOf, { foodBank: FOOD_BANK });
    save('fasttrack_snapshot_v2', snap);
    const send = (token) => fetch('/api/snapshot', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { 'x-publish-token': token } : {}) }, body: JSON.stringify(snap) });
    try {
      let token = sessionStorage.getItem('fasttrack_publish_token') || '';
      let r = await send(token);
      if (r.status === 401) {
        token = window.prompt('Enter the staff publish token') || '';
        if (!token) return;
        r = await send(token);
        if (r.ok) sessionStorage.setItem('fasttrack_publish_token', token);
      }
      const j = await r.json();
      setPublished(r.ok ? { ok: true, text: `Published ${j.pantries} `+(j.pantries === 1 ? 'pantry' : 'pantries')+` to the community page.` } : { ok: false, text: j.error || 'Publishing failed.' });
    } catch {
      setPublished({ ok: true, text: 'Saved in this browser (the server could not be reached).' });
    }
  };

  const missing = READY_KINDS.filter((k) => !exp[k]);

  return (
    <div className="console theme-dark">
      <Header variant="dark" active="foodbank">
        {model && <span className="asof">Exports as of <strong>{fmtDate(model.asOf)}</strong></span>}
      </Header>

      <div className="console-map">
        <Map3D theme="dark" center={FOOD_BANK} tileUrl={config.tileUrl} onPick={onPick} onReady={setMap}
          label="3D map of the food bank and its partner pantries. The same information is in the side panels." />
      </div>

      {/* export bar */}
      <section
        className={`glass upload ${drag ? 'drag' : ''}`}
        aria-label="Add exports"
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
      >
        <div className="upload-main">
          <span className="upload-icon" aria-hidden="true">⤒</span>
          <div>
            <strong>{model ? 'Exports loaded' : 'Add the warehouse exports'}</strong>
            <span className="muted"> {model ? 'Drop newer CSVs any time to refresh.' : 'Drop CSV files here: inventory, partners and distribution calendar.'}</span>
          </div>
          <input ref={fileInput} type="file" accept=".csv,text/csv" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          <button className="btn btn-mint" onClick={() => fileInput.current?.click()}>Choose files</button>
          {hasSample && !model && <button className="btn btn-ghost" onClick={loadSample}>Load sample exports</button>}
          {Object.keys(exp).length > 0 && <button className="btn btn-ghost" onClick={clearAll}>Clear</button>}
        </div>
        <ul className="chips" aria-label="Export files">
          {Object.entries(EXPORT_KINDS).map(([k, info]) => (
            <li key={k} className={`chip ${exp[k] ? 'chip-on' : ''}`} title={exp[k]?.name || info.file}>
              <span aria-hidden="true">{exp[k] ? '✓' : '○'}</span> {info.label}{exp[k] ? ` · ${exp[k].rows.length} rows` : ''}
            </li>
          ))}
          {unknownFiles.map((n) => <li key={n} className="chip chip-bad">Not recognised: {n}</li>)}
        </ul>
        {(busy || error) && <p className={error ? 'note-bad' : 'muted'} role="status">{error || busy}</p>}
      </section>

      {/* food cards */}
      <section className="glass panel-left" aria-label="Food received">
        <div className="panel-head">
          <h2>Food received</h2>
          {model && <span className="muted">{model.foods.length} items · {model.nonFood} non-food pallets set aside</span>}
        </div>
        {model ? (
          <>
            <div className="seg seg-small" role="tablist" aria-label="Filter food">
              {FILTERS.map(([id, label]) => (
                <button key={id} role="tab" aria-selected={filter === id} className={filter === id ? 'on' : ''} onClick={() => setFilter(id)}>{label}</button>
              ))}
            </div>
            <ul className="food-list">
              {shown.map((f) => {
                const plan = model.plans[f.id];
                const isSel = selFood?.id === f.id;
                return (
                  <li key={f.id}>
                    <button className={`food-card ${isSel ? 'sel' : ''}`} onClick={() => setSel(isSel ? null : { type: 'food', id: f.id })} aria-pressed={isSel}>
                      <FoodThumb food={f} size={52} />
                      <span className="food-main">
                        <span className="food-name">{f.name}</span>
                        <span className="food-meta">{fmtLbs(f.lbs)} · {STORAGE_ICON[f.storage]} {f.storage}{f.tefap ? ' · TEFAP' : ''}</span>
                        <Dots days={f.daysLeft} />
                      </span>
                      <span className="food-side">
                        <span className={`pill pill-${band(f.daysLeft)}`}>{fmtDaysLeft(f.daysLeft)}</span>
                        <span className="food-action">{ACTION_LABEL[plan.action]}</span>
                        {confirmed[confirmKey(f.id)] && <span className="pill pill-fresh">Confirmed</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
              {!shown.length && <li className="muted empty">Nothing in this view.</li>}
            </ul>
          </>
        ) : (
          <div className="empty-hero">
            <p>Once the exports are added, every food pallet appears here with its shelf life, and the partner pantries appear on the map.</p>
            <ol className="steps">
              <li><b>Add exports</b> from the warehouse system (read-only; nothing is written back).</li>
              <li><b>Pick a food</b> to see the recommended route.</li>
              <li><b>Click a pantry</b> to see what it needs and what will last the trip.</li>
              <li><b>Confirm</b> the routes you agree with and publish pick-up info to the community page.</li>
            </ol>
            {!!missing.length && Object.keys(exp).length > 0 && <p className="note-bad">Still needed: {missing.map((k) => EXPORT_KINDS[k].label).join(', ')}.</p>}
          </div>
        )}
      </section>

      {/* KPI strip */}
      {kpis && (
        <section className="kpis" aria-label="Summary">
          <Kpi label="Near-date food (≤3 days)" value={fmtLbs(kpis.urgentLbs)} chip={`${kpis.urgentCount} items`} />
          <Kpi label="Placed with partners" value={fmtLbs(kpis.placed)} chip={`${kpis.partners} pantries`} />
          <Kpi label="Need a fallback" value={kpis.fallback} chip="nearby or compost" tone="amber" />
          <div className="kpi kpi-action">
            <span className="kpi-label">Confirmed routes</span>
            <span className="kpi-value">{kpis.confirmed}</span>
            <button className="btn btn-mint btn-sm" onClick={publish} disabled={!kpis.confirmed}>Publish to community</button>
            {published && <span className={published.ok ? 'muted' : 'note-bad'} role="status">{published.text}</span>}
          </div>
        </section>
      )}

      {/* detail */}
      {model && (selFood || selPartner) && (
        <aside className="glass panel-right" aria-label="Details">
          <button className="close" onClick={() => setSel(null)} aria-label="Close details">×</button>
          {selFood && <FoodDetail food={selFood} plan={model.plans[selFood.id]} partnersById={partnersById} ai={ai[selFood.id]}
            confirmed={!!confirmed[confirmKey(selFood.id)]} onConfirm={() => toggleConfirm(selFood, model.plans[selFood.id])}
            onPartner={(id) => setSel({ type: 'pantry', id })} />}
          {selPartner && <PartnerDetail partner={selPartner} model={model} onFood={(id) => setSel({ type: 'food', id })} />}
        </aside>
      )}

      <div className="legend glass" aria-hidden="true">
        <span><i style={{ background: '#5fe0b5' }} /> Recommended</span>
        <span><i style={{ background: '#f5b44a' }} /> Same-day nearby</span>
        <span><i style={{ background: '#ef6f5e' }} /> Would expire first</span>
        <span><i style={{ background: '#9aa3a6' }} /> Other pantry</span>
      </div>
    </div>
  );
}

function Kpi({ label, value, chip, tone }) {
  return (
    <div className="kpi">
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}</span>
      {chip && <span className={`kpi-chip ${tone ? `kpi-chip-${tone}` : ''}`}>{chip}</span>}
    </div>
  );
}

/** Dotted shelf-life meter: one dot per day, up to 14. */
function Dots({ days }) {
  const n = 14, filled = Math.max(0, Math.min(n, days));
  return (
    <span className={`dots dots-${band(days)}`} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => <i key={i} className={i < filled ? 'on' : ''} />)}
    </span>
  );
}

function FoodDetail({ food, plan, partnersById, ai, confirmed, onConfirm, onPartner }) {
  const name = (id) => partnersById[id]?.name || id;
  const aiPicks = ai && ai !== 'loading' ? ai.partnerIds : null;
  const allocs = aiPicks ? [...plan.allocations].sort((a, b) => idx(aiPicks, a.partnerId) - idx(aiPicks, b.partnerId)) : plan.allocations;
  const extra = aiPicks ? aiPicks.filter((id) => !plan.allocations.some((a) => a.partnerId === id)) : [];
  return (
    <div className="detail">
      <div className="detail-head">
        <FoodThumb food={food} size={84} />
        <div>
          <p className="eyebrow">{food.category} · {STORAGE_ICON[food.storage]} {food.storage}</p>
          <h2>{food.name}</h2>
          <p className="muted">{fmtLbs(food.lbs)} on {food.pallets.length} pallet{food.pallets.length === 1 ? '' : 's'} · expires {fmtDate(food.expiresOn)}</p>
        </div>
      </div>
      <div className="meter-row">
        <span className={`pill pill-${band(food.daysLeft)}`}>{fmtDaysLeft(food.daysLeft)}</span>
        <Dots days={food.daysLeft} />
      </div>

      <div className="rec">
        <div className="rec-head">
          <h3>Recommended route</h3>
          {ai === 'loading' ? <span className="badge badge-ai pulse">AI checking…</span>
            : ai ? <span className="badge badge-ai" title="Ranked by Gemini, checked against the rules">AI ranked</span>
              : <span className="badge" title="Rules: storage, distribution dates, drive time, capacity">Rules</span>}
        </div>
        <p>{plan.summary}</p>
        {ai && ai !== 'loading' && ai.reason && <p className="ai-reason">“{ai.reason}”</p>}

        {allocs.length > 0 && (
          <ol className="route">
            <li className="route-stop route-origin"><span className="stop-dot" /> <span><b>{FOOD_BANK.name}</b><small>Leaves the dock {fmtTime(`${String(config.dispatchHour).padStart(2, '0')}:00`)} on {fmtDate(allocs[0].arrival.date)}</small></span></li>
            {allocs.map((a) => (
              <li key={a.partnerId} className="route-stop">
                <span className="stop-dot ok" />
                <button className="link" onClick={() => onPartner(a.partnerId)}>
                  <b>{name(a.partnerId)}</b>
                  <small>{fmtLbs(a.lbs)} · {fmtMin(a.travelMin)} drive · hands out {fmtDate(a.distribution.date)} {fmtTime(a.distribution.start)} · {a.marginDays >= 1 ? `${a.marginDays} day${a.marginDays === 1 ? '' : 's'} to spare` : 'last day'}</small>
                </button>
              </li>
            ))}
          </ol>
        )}
        {extra.length > 0 && <p className="muted">AI would also consider: {extra.map(name).join(', ')}.</p>}

        {plan.nearby.length > 0 && (
          <div className="fallback fallback-amber">
            <h4>Same-day offer to pantries near the food bank</h4>
            <ul>
              {plan.nearby.map((a) => (
                <li key={a.partnerId}><button className="link" onClick={() => onPartner(a.partnerId)}><b>{name(a.partnerId)}</b></button> · {a.km} km · {fmtMin(a.travelMin)} · ~{fmtLbs(a.lbs)}{a.callFirst ? ' · call first' : ''}</li>
              ))}
            </ul>
          </div>
        )}

        {plan.fertilizer && (
          <div className="fallback fallback-green">
            <h4>{plan.fertilizer.emoji} If it can’t be eaten: {plan.fertilizer.title}</h4>
            <p>{plan.fertilizer.reason}</p>
            <details><summary>How to do it</summary><ol>{plan.fertilizer.steps.map((s) => <li key={s}>{s}</li>)}</ol><p className="muted">{plan.fertilizer.safety}</p></details>
          </div>
        )}

        {plan.leftoverLbs > 0 && plan.action === 'partial' && <p className="muted">{fmtLbs(plan.leftoverLbs)} stays on the shelf for regular partner orders.</p>}
        {plan.cautions.map((c) => <p key={c} className="caution">⚠ {c}</p>)}
      </div>

      {(plan.allocations.length > 0 || plan.nearby.length > 0) && (
        <button className={`btn ${confirmed ? 'btn-ghost' : 'btn-mint'} btn-block`} onClick={onConfirm}>
          {confirmed ? 'Confirmed · undo' : 'Confirm this route'}
        </button>
      )}
      <p className="fineprint">A recommendation only. Staff make the food-safety call and the final decision on where it goes.</p>

      <details className="why">
        <summary>Why not other pantries?</summary>
        <ul>
          {plan.assessments.filter((a) => a.status !== 'ok' && a.status !== 'tight').slice(0, 8).map((a) => (
            <li key={a.partnerId}><b>{name(a.partnerId)}</b>: {a.note}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
const idx = (arr, v) => { const i = arr.indexOf(v); return i < 0 ? 99 : i; };

function PartnerDetail({ partner, model, onFood }) {
  const route = model.routes[partner.id];
  const o = partnerOutlook(partner, model.foods, model.plans, route, model.asOf, { dispatchHour: config.dispatchHour, lbsPerHousehold: config.lbsPerHousehold });
  const urgent = o.outlook.filter((x) => x.food.daysLeft <= 7).slice(0, 14);
  return (
    <div className="detail">
      <div className="detail-head">
        <span className="house-badge" aria-hidden="true">🏠</span>
        <div>
          <p className="eyebrow">{partner.type} · {partner.town} {partner.zip}</p>
          <h2>{partner.name}</h2>
          <p className="muted">{partner.getsFoodBy || 'Delivery'} · {partner.familiesPerWeek} families a week</p>
        </div>
      </div>

      <div className="stat-row">
        <div className="stat"><span className="kpi-label">Drive from food bank</span><span className="stat-value">{fmtMin(route?.min)}</span><span className="muted">{route?.km} km{route?.source === 'estimate' ? ' (est.)' : ''}</span></div>
        <div className="stat"><span className="kpi-label">Next distribution</span><span className="stat-value">{o.next ? fmtDate(o.next.date) : '—'}</span><span className="muted">{o.next ? fmtTime(o.next.start) : 'none scheduled'}</span></div>
      </div>

      <h3>What they need</h3>
      <ul className="needs">{o.needs.map((n) => <li key={n}>{n}</li>)}</ul>

      {o.assigned.length > 0 && (
        <>
          <h3>Recommended for them</h3>
          <ul className="mini-foods">
            {o.assigned.map((a) => (
              <li key={a.food.id}><button className="link" onClick={() => onFood(a.food.id)}><FoodThumb food={a.food} size={30} /> {a.food.name}</button> <span className="muted">{fmtLbs(a.lbs)} · {a.kind === 'same-day' ? 'same-day' : fmtDate(a.date)}</span></li>
            ))}
          </ul>
        </>
      )}

      <h3>Will our near-date food last the trip?</h3>
      <ul className="outlook">
        {urgent.map((x) => (
          <li key={x.food.id}>
            <button className="link" onClick={() => onFood(x.food.id)}><FoodThumb food={x.food} size={30} /> <span>{x.food.name}</span></button>
            <span className={`pill pill-st-${x.status}`} title={x.note}>{STATUS_LABEL[x.status]}</span>
          </li>
        ))}
        {!urgent.length && <li className="muted">No food expiring within a week.</li>}
      </ul>
      <p className="fineprint">Pantry location is approximate (ZIP code). Drive times from OpenStreetMap routing.</p>
    </div>
  );
}
