// The 3D map used by both the food bank console (dark) and the community page (warm).
// OpenStreetMap tiles on the ground (Web Mercator, ~1 unit = 1 km), the food bank warehouse,
// pantry houses with floating food models, and animated route arcs.
// Load this module with dynamic import() (browser only) and call dispose() on unmount.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { foodBankModel, pantryModel, personModel, foodModel, PALETTE } from './models.js';

export const STATUS_COLORS = { ok: PALETTE.mint, tight: PALETTE.amber, expires: PALETTE.coral, idle: PALETTE.grey, fresh: 0x6cbf4f, selected: 0xffffff };

const THEMES = {
  dark: { bg: 0x0c1714, tint: 0x56676a, fog: [60, 170], ground: 0x10201b, light: 1.1, arc: PALETTE.mint },
  warm: { bg: 0xf4e9cf, tint: 0xfff1d6, fog: [70, 190], ground: 0xeadcbc, light: 1.5, arc: 0x2f7d4f },
};

const merc = (lat, lng) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: (lng + 180) / 360, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) };
};

export function createMap(container, { theme = 'dark', center, tileUrl, onPick, reducedMotion = false, markerBoost = theme === 'warm' ? 1.7 : 1 } = {}) {
  const T = THEMES[theme] || THEMES.dark;
  const W = () => container.clientWidth || 800, H = () => container.clientHeight || 600;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(W(), H());
  renderer.shadowMap.enabled = true;
  renderer.domElement.className = 'map-canvas';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(T.bg);
  scene.fog = new THREE.Fog(T.bg, T.fog[0], T.fog[1]);
  scene.add(new THREE.HemisphereLight(0xffffff, theme === 'dark' ? 0x0d2a22 : 0xd9c7a0, T.light));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-30, 60, 40); scene.add(sun);

  const camera = new THREE.PerspectiveCamera(45, W() / H(), 0.1, 600);
  camera.position.set(0, 38, 46);
  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, maxPolarAngle: 1.3, minDistance: 3, maxDistance: 150, screenSpacePanning: false });

  const origin = merc(center.lat, center.lng);
  const S = 40075 * Math.cos((center.lat * Math.PI) / 180);
  const toWorld = (p) => { const m = merc(p.lat, p.lng); return new THREE.Vector3((m.x - origin.x) * S, 0, (m.y - origin.y) * S); };

  const disposables = [];
  const track = (x) => { disposables.push(x); return x; };

  /* ground + tiles */
  const ground = new THREE.Mesh(track(new THREE.PlaneGeometry(800, 800)), track(new THREE.MeshStandardMaterial({ color: T.ground, roughness: 1 })));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.03; ground.receiveShadow = true; scene.add(ground);
  const Z = 11, R = 4, n = 2 ** Z;
  const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous');
  const tileGeo = track(new THREE.PlaneGeometry(S / n, S / n));
  const cx = Math.floor(origin.x * n), cy = Math.floor(origin.y * n);
  const url = tileUrl || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  for (let dx = -R; dx <= R; dx++) for (let dy = -R; dy <= R; dy++) {
    const tx = cx + dx, ty = cy + dy;
    const m = track(new THREE.MeshStandardMaterial({ color: T.tint, roughness: 1, transparent: true, opacity: 0 }));
    loader.load(url.replace('{z}', Z).replace('{x}', tx).replace('{y}', ty), (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; track(tex);
      m.map = tex; m.opacity = 1; m.transparent = false; m.needsUpdate = true;
    }, undefined, () => {});
    const tile = new THREE.Mesh(tileGeo, m);
    tile.rotation.x = -Math.PI / 2; tile.receiveShadow = true;
    tile.position.set(((tx + 0.5) / n - origin.x) * S, 0, ((ty + 0.5) / n - origin.y) * S);
    scene.add(tile);
  }

  /* layers */
  const layers = { bank: new THREE.Group(), pantries: new THREE.Group(), routes: new THREE.Group(), user: new THREE.Group() };
  Object.values(layers).forEach((g) => scene.add(g));
  const pickables = [];
  const pantryIndex = new Map();
  const travellers = [];
  const floaters = [];
  let markerScale = 1;
  let selected = null;
  let bankPos = new THREE.Vector3();

  const ringGeo = track(new THREE.RingGeometry(0.55, 0.75, 32));
  const ring = (color, opacity = 0.9) => {
    const r = new THREE.Mesh(ringGeo, track(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false })));
    r.rotation.x = -Math.PI / 2; r.position.y = 0.04; return r;
  };
  const clear = (group) => {
    for (const c of [...group.children]) group.remove(c);
    for (let i = pickables.length - 1; i >= 0; i--) if (pickables[i].userData.layer === group) pickables.splice(i, 1);
  };

  function setFoodBank(fb) {
    clear(layers.bank);
    if (!fb) return;
    const g = new THREE.Group();
    g.add(foodBankModel());
    const r = ring(theme === 'dark' ? PALETTE.mint : 0x2f7d4f, 0.7); r.scale.setScalar(2.2); g.add(r);
    bankPos = toWorld(fb); g.position.copy(bankPos);
    g.userData = { pick: { type: 'foodbank', id: 'foodbank', label: fb.name, sub: 'Food bank' }, layer: layers.bank, base: 1.6 };
    layers.bank.add(g); pickables.push(g);
  }

  /** pantries: [{id, lat, lng, name, sub, status, kinds: string[]}] */
  function setPantries(list) {
    clear(layers.pantries); pantryIndex.clear(); floaters.length = 0;
    for (const p of list) {
      const color = STATUS_COLORS[p.status] ?? STATUS_COLORS.idle;
      const g = new THREE.Group();
      const house = pantryModel(color); g.add(house);
      const r = ring(color, 0.85); g.add(r);
      (p.kinds || []).slice(0, 3).forEach((k, i, arr) => {
        const f = foodModel(k); f.scale.setScalar(0.55);
        f.position.set((i - (arr.length - 1) / 2) * 0.42, 1.15, 0);
        f.userData.phase = i * 1.3 + p.lat * 50; g.add(f); floaters.push(f);
      });
      g.position.copy(toWorld(p));
      g.userData = { pick: { type: 'pantry', id: p.id, label: p.name, sub: p.sub }, layer: layers.pantries, base: 1.25, ring: r };
      layers.pantries.add(g); pickables.push(g); pantryIndex.set(p.id, g);
    }
    applySelection();
  }

  /** routes from the food bank: [{id, lat, lng, kind, color}] */
  function setRoutes(list, from = null) {
    for (const c of [...layers.routes.children]) { if (c.userData.own) c.geometry.dispose(); layers.routes.remove(c); }
    travellers.length = 0;
    const start = from ? toWorld(from) : bankPos.clone();
    list.forEach((rt, i) => {
      const end = toWorld(rt);
      const len = start.distanceTo(end);
      const mid = start.clone().lerp(end, 0.5); mid.y = Math.max(2, len * 0.28);
      const curve = new THREE.QuadraticBezierCurve3(start.clone().setY(0.6), mid, end.clone().setY(0.6));
      const color = rt.color ?? T.arc;
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.09, 6), track(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 })));
      tube.userData.own = true; layers.routes.add(tube);
      const food = foodModel(rt.kind || 'box'); food.scale.setScalar(1.1);
      food.userData = { curve, offset: i / Math.max(1, list.length), speed: 0.12 + 2 / Math.max(10, len) };
      layers.routes.add(food); travellers.push(food);
    });
  }

  function setUser(pos) {
    clear(layers.user);
    if (!pos) return;
    const g = new THREE.Group(); g.add(personModel()); const r = ring(PALETTE.coral, 0.8); r.scale.setScalar(1.2); g.add(r);
    g.position.copy(toWorld(pos)); g.userData = { base: 1.4, layer: layers.user };
    layers.user.add(g);
  }

  function applySelection() {
    for (const [id, g] of pantryIndex) g.userData.selected = id === selected;
  }
  function select(id) { selected = id; applySelection(); }

  /* camera moves */
  let fly = null;
  function flyTo(pos, distance = 18) {
    const target = pos.isVector3 ? pos.clone() : toWorld(pos);
    const dir = camera.position.clone().sub(controls.target).normalize();
    if (dir.y < 0.45) { dir.y = 0.6; dir.normalize(); }
    const endPos = target.clone().add(dir.multiplyScalar(distance));
    if (reducedMotion) { controls.target.copy(target); camera.position.copy(endPos); return; }
    fly = { t: 0, fromPos: camera.position.clone(), fromTarget: controls.target.clone(), endPos, target };
  }
  function fitTo(points, pad = 1.25) {
    if (!points.length) return;
    const box = new THREE.Box3(); points.forEach((p) => box.expandByPoint(toWorld(p)));
    const c = box.getCenter(new THREE.Vector3()); const size = box.getSize(new THREE.Vector3());
    const span = Math.max(size.x, size.z, 14) * pad;
    flyTo(c, span / (2 * Math.tan((camera.fov * Math.PI) / 360)) * 0.95);
  }

  /* hover + click */
  const tip = document.createElement('div'); tip.className = 'map-tip'; tip.hidden = true; container.appendChild(tip);
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  const pickAt = (ev) => {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(pickables, true)[0];
    let o = hit?.object; while (o && !o.userData?.pick) o = o.parent;
    return o ? { pick: o.userData.pick, rect } : null;
  };
  let down = null;
  const onMove = (ev) => {
    const h = pickAt(ev);
    renderer.domElement.style.cursor = h ? 'pointer' : '';
    if (!h) { tip.hidden = true; return; }
    tip.hidden = false;
    tip.innerHTML = '';
    const b = document.createElement('strong'); b.textContent = h.pick.label; tip.appendChild(b);
    if (h.pick.sub) { const s = document.createElement('span'); s.textContent = h.pick.sub; tip.appendChild(s); }
    tip.style.left = `${ev.clientX - h.rect.left + 14}px`; tip.style.top = `${ev.clientY - h.rect.top + 14}px`;
  };
  const onDown = (ev) => { down = { x: ev.clientX, y: ev.clientY }; };
  const onUp = (ev) => {
    if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 5) { down = null; return; }
    down = null;
    const h = pickAt(ev);
    onPick?.(h ? h.pick : null);
  };
  const onLeave = () => { tip.hidden = true; };
  renderer.domElement.addEventListener('pointermove', onMove);
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointerup', onUp);
  renderer.domElement.addEventListener('pointerleave', onLeave);

  const ro = new ResizeObserver(() => { camera.aspect = W() / H(); camera.updateProjectionMatrix(); renderer.setSize(W(), H()); });
  ro.observe(container);

  /* loop */
  let last = performance.now(), elapsed = 0;
  renderer.setAnimationLoop(() => {
    const now = performance.now(); const dt = Math.min((now - last) / 1000, 0.1); last = now; elapsed += dt; const t = elapsed;
    if (fly) {
      fly.t = Math.min(1, fly.t + dt / 1.1);
      const e = fly.t < 0.5 ? 4 * fly.t ** 3 : 1 - (-2 * fly.t + 2) ** 3 / 2;
      camera.position.lerpVectors(fly.fromPos, fly.endPos, e);
      controls.target.lerpVectors(fly.fromTarget, fly.target, e);
      if (fly.t >= 1) fly = null;
    }
    controls.update();
    // keep markers readable at any zoom
    markerScale = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) / 42, 0.3, 3);
    for (const g of [...layers.bank.children, ...layers.pantries.children, ...layers.user.children]) {
      const sel = g.userData.selected;
      const s = markerScale * markerBoost * (g.userData.base || 1) * (sel ? 1.45 : 1);
      g.scale.setScalar(s);
      if (g.userData.ring) g.userData.ring.material.opacity = sel ? 0.6 + 0.4 * Math.sin(t * 5) : 0.85;
    }
    if (!reducedMotion) {
      for (const f of floaters) { f.position.y = 1.15 + Math.sin(t * 2 + f.userData.phase) * 0.08; f.rotation.y = t * 0.8 + f.userData.phase; }
      for (const f of travellers) {
        const u = (t * f.userData.speed + f.userData.offset) % 1;
        f.position.copy(f.userData.curve.getPoint(u)); f.rotation.y = t * 2;
        f.scale.setScalar(markerScale * 0.9);
      }
    } else {
      for (const f of travellers) { f.position.copy(f.userData.curve.getPoint(0.5)); f.scale.setScalar(markerScale * 0.9); }
    }
    renderer.render(scene, camera);
  });

  function dispose() {
    renderer.setAnimationLoop(null);
    ro.disconnect();
    renderer.domElement.removeEventListener('pointermove', onMove);
    renderer.domElement.removeEventListener('pointerdown', onDown);
    renderer.domElement.removeEventListener('pointerup', onUp);
    renderer.domElement.removeEventListener('pointerleave', onLeave);
    for (const c of layers.routes.children) if (c.userData.own) c.geometry.dispose();
    controls.dispose();
    disposables.forEach((d) => d.dispose?.());
    renderer.dispose();
    renderer.domElement.remove(); tip.remove();
  }

  return { setFoodBank, setPantries, setRoutes, setUser, select, flyTo, fitTo, dispose, toWorld };
}
