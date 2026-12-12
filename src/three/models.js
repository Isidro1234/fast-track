// Procedural low-poly 3D illustrations: the food bank warehouse, pantry houses and foods.
// Geometries and materials are cached and shared, so many markers stay cheap.
import * as THREE from 'three';

const geo = new Map();
const mat = new Map();
const G = (key, make) => geo.get(key) || (geo.set(key, make()), geo.get(key));
const M = (color, opts = {}) => {
  const key = `${color}|${JSON.stringify(opts)}`;
  if (!mat.has(key)) mat.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.05, flatShading: true, ...opts }));
  return mat.get(key);
};
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o; };

export const PALETTE = {
  mint: 0x5fe0b5, teal: 0x2bb3a3, olive: 0x2f3a1e, cream: 0xfbf3e0, amber: 0xf5b44a, coral: 0xef6f5e,
  grey: 0x9aa3a6, wall: 0xf4efe6, roof: 0x3d4a3a, wood: 0xb7814f,
};

/* ---------------- buildings ---------------- */

function gableRoof(w, d, h, color) {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(0, h); shape.lineTo(-w / 2, 0);
  const g = G(`roof${w}|${d}|${h}`, () => { const e = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }); e.translate(0, 0, -d / 2); return e; });
  return mesh(g, M(color));
}

/** The food bank: a warehouse with a gable roof, loading docks and a truck. About 2.4 units wide. */
export function foodBankModel() {
  const g = new THREE.Group();
  g.name = 'foodbank';
  g.add(mesh(G('fb-base', () => new THREE.BoxGeometry(2.6, 0.08, 1.9)), M(0x56605a), 0, 0.04, 0));
  g.add(mesh(G('fb-body', () => new THREE.BoxGeometry(2.2, 0.9, 1.3)), M(PALETTE.wall), 0, 0.53, -0.15));
  // profile across z (1.42 wide), extruded 2.36 along x after the quarter turn, so the ridge runs along x
  const roof = gableRoof(1.42, 2.36, 0.45, PALETTE.teal); roof.position.set(0, 0.98, -0.15); roof.rotation.y = Math.PI / 2; g.add(roof);
  for (let i = -1; i <= 1; i++) g.add(mesh(G('fb-door', () => new THREE.BoxGeometry(0.42, 0.55, 0.04)), M(0x46524c), i * 0.62, 0.36, 0.52));
  g.add(mesh(G('fb-sign', () => new THREE.BoxGeometry(1.0, 0.2, 0.04)), M(PALETTE.mint, { emissive: PALETTE.mint, emissiveIntensity: 0.35 }), 0, 0.86, 0.52));
  // truck
  const t = new THREE.Group();
  t.add(mesh(G('tr-box', () => new THREE.BoxGeometry(0.42, 0.36, 0.8)), M(0xffffff), 0, 0.3, 0));
  t.add(mesh(G('tr-cab', () => new THREE.BoxGeometry(0.4, 0.28, 0.26)), M(PALETTE.mint), 0, 0.24, 0.53));
  for (const [x, z] of [[-0.2, -0.25], [0.2, -0.25], [-0.2, 0.5], [0.2, 0.5]]) {
    const w = mesh(G('tr-wheel', () => new THREE.CylinderGeometry(0.08, 0.08, 0.06, 12)), M(0x222222), x, 0.1, z); w.rotation.z = Math.PI / 2; t.add(w);
  }
  t.position.set(0.95, 0.04, 0.75); t.rotation.y = 0.3;
  g.add(t);
  // pallets in the yard
  for (let i = 0; i < 3; i++) g.add(mesh(G('pallet', () => new THREE.BoxGeometry(0.22, 0.18, 0.22)), M([PALETTE.amber, 0x8bc34a, PALETTE.coral][i]), -1.0 + i * 0.26, 0.17, 0.75));
  return g;
}

/** A small pantry: a house with an awning. `accent` colours the awning (the pantry's status). */
export function pantryModel(accent = PALETTE.mint) {
  const g = new THREE.Group();
  g.name = 'pantry';
  g.add(mesh(G('p-body', () => new THREE.BoxGeometry(0.7, 0.5, 0.6)), M(PALETTE.wall), 0, 0.25, 0));
  const roof = gableRoof(0.84, 0.72, 0.34, PALETTE.roof); roof.position.set(0, 0.5, 0); g.add(roof);
  g.add(mesh(G('p-door', () => new THREE.BoxGeometry(0.16, 0.28, 0.03)), M(PALETTE.wood), 0, 0.14, 0.31));
  const awning = mesh(G('p-awning', () => new THREE.BoxGeometry(0.58, 0.04, 0.2)), M(accent), 0, 0.36, 0.38); awning.rotation.x = 0.35; awning.name = 'awning';
  g.add(awning);
  g.add(mesh(G('p-win', () => new THREE.BoxGeometry(0.14, 0.12, 0.03)), M(0xcfe9f2, { emissive: 0xffe9b0, emissiveIntensity: 0.25 }), -0.22, 0.3, 0.31));
  g.add(mesh(G('p-win', () => new THREE.BoxGeometry(0.14, 0.12, 0.03)), M(0xcfe9f2, { emissive: 0xffe9b0, emissiveIntensity: 0.25 }), 0.22, 0.3, 0.31));
  return g;
}

/** A person marker for "you are here". */
export function personModel() {
  const g = new THREE.Group();
  g.add(mesh(G('u-body', () => new THREE.CapsuleGeometry(0.16, 0.3, 4, 10)), M(PALETTE.coral), 0, 0.32, 0));
  g.add(mesh(G('u-head', () => new THREE.SphereGeometry(0.14, 14, 10)), M(0xffd8b5), 0, 0.72, 0));
  return g;
}

/* ---------------- foods ---------------- */

const FOODS = {
  apple: () => { const g = new THREE.Group(); g.add(mesh(G('f-apple', () => new THREE.SphereGeometry(0.3, 16, 12)), M(0xe0453a))); g.add(mesh(G('f-stem', () => new THREE.CylinderGeometry(0.02, 0.02, 0.14)), M(0x6b4a2b), 0, 0.33, 0)); const l = mesh(G('f-leaf', () => new THREE.SphereGeometry(0.08, 8, 6)), M(0x5bae4a), 0.08, 0.36, 0); l.scale.set(1.4, 0.4, 0.8); g.add(l); return g; },
  orange: () => { const g = new THREE.Group(); g.add(mesh(G('f-orange', () => new THREE.SphereGeometry(0.3, 16, 12)), M(0xf59a23))); g.add(mesh(G('f-leaf', () => new THREE.SphereGeometry(0.08, 8, 6)), M(0x5bae4a), 0, 0.3, 0)); return g; },
  banana: () => { const g = new THREE.Group(); const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.35, 0.15, 0), new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0.35, 0.15, 0)); g.add(mesh(G('f-banana', () => new THREE.TubeGeometry(curve, 16, 0.09, 8)), M(0xf7d54a))); return g; },
  carrot: () => { const g = new THREE.Group(); const c = mesh(G('f-carrot', () => new THREE.ConeGeometry(0.13, 0.6, 10)), M(0xf07a28)); c.rotation.z = Math.PI; g.add(c); for (let i = -1; i <= 1; i++) { const l = mesh(G('f-top', () => new THREE.ConeGeometry(0.04, 0.22, 5)), M(0x4caf50), i * 0.05, 0.38, 0); l.rotation.z = i * 0.35; g.add(l); } return g; },
  cabbage: () => { const g = new THREE.Group(); g.add(mesh(G('f-cab', () => new THREE.IcosahedronGeometry(0.3, 1)), M(0x8bc34a))); g.add(mesh(G('f-cab2', () => new THREE.IcosahedronGeometry(0.22, 1)), M(0xb6dd73), 0, 0.12, 0)); return g; },
  potato: () => { const g = new THREE.Group(); const p = mesh(G('f-pot', () => new THREE.DodecahedronGeometry(0.26, 1)), M(0xc49a5c)); p.scale.set(1.3, 0.85, 1); g.add(p); return g; },
  bread: () => { const g = new THREE.Group(); const b = mesh(G('f-bread', () => new THREE.CapsuleGeometry(0.2, 0.36, 6, 12)), M(0xd99a4e)); b.rotation.z = Math.PI / 2; b.scale.set(1, 1, 0.8); g.add(b); for (let i = -1; i <= 1; i++) { const s = mesh(G('f-score', () => new THREE.BoxGeometry(0.03, 0.02, 0.2)), M(0xf3d3a0), i * 0.14, 0.18, 0); s.rotation.y = 0.5; g.add(s); } return g; },
  milk: () => { const g = new THREE.Group(); g.add(mesh(G('f-milk', () => new THREE.BoxGeometry(0.32, 0.5, 0.32)), M(0xffffff))); g.add(mesh(G('f-milkband', () => new THREE.BoxGeometry(0.33, 0.14, 0.33)), M(0x4aa3df), 0, 0.02, 0)); const r = gableRoof(0.32, 0.32, 0.14, 0xe9f4fb); r.position.y = 0.25; g.add(r); return g; },
  cheese: () => { const g = new THREE.Group(); const c = mesh(G('f-cheese', () => new THREE.CylinderGeometry(0.34, 0.34, 0.24, 3, 1)), M(0xf7c948)); c.rotation.y = 0.5; g.add(c); return g; },
  egg: () => { const g = new THREE.Group(); const e = mesh(G('f-egg', () => new THREE.SphereGeometry(0.2, 14, 10)), M(0xf6efe1)); e.scale.set(1, 1.3, 1); g.add(e); return g; },
  yogurt: () => { const g = new THREE.Group(); g.add(mesh(G('f-yog', () => new THREE.CylinderGeometry(0.22, 0.17, 0.34, 14)), M(0xffffff))); g.add(mesh(G('f-lid', () => new THREE.CylinderGeometry(0.23, 0.23, 0.03, 14)), M(0xe57fa6), 0, 0.18, 0)); return g; },
  meat: () => { const g = new THREE.Group(); const m = mesh(G('f-meat', () => new THREE.SphereGeometry(0.25, 12, 10)), M(0xc0503f)); m.scale.set(1.2, 0.9, 1); g.add(m); const b = mesh(G('f-bone', () => new THREE.CylinderGeometry(0.05, 0.05, 0.36)), M(0xf3ead8), 0.3, 0, 0); b.rotation.z = Math.PI / 2; g.add(b); return g; },
  fish: () => { const g = new THREE.Group(); const b = mesh(G('f-fish', () => new THREE.SphereGeometry(0.24, 12, 10)), M(0x7fb3c8)); b.scale.set(1.5, 0.7, 0.5); g.add(b); const t = mesh(G('f-tail', () => new THREE.ConeGeometry(0.15, 0.2, 4)), M(0x5f97ad), -0.42, 0, 0); t.rotation.z = Math.PI / 2; g.add(t); return g; },
  meal: () => { const g = new THREE.Group(); g.add(mesh(G('f-tray', () => new THREE.BoxGeometry(0.6, 0.12, 0.44)), M(0x2f3a1e))); g.add(mesh(G('f-rice', () => new THREE.SphereGeometry(0.13, 10, 8)), M(0xfafafa), -0.13, 0.1, 0)); g.add(mesh(G('f-veg', () => new THREE.SphereGeometry(0.1, 8, 6)), M(0x6cbf4f), 0.14, 0.09, -0.08)); g.add(mesh(G('f-veg2', () => new THREE.SphereGeometry(0.09, 8, 6)), M(0xe0453a), 0.15, 0.09, 0.1)); return g; },
  can: () => { const g = new THREE.Group(); g.add(mesh(G('f-can', () => new THREE.CylinderGeometry(0.2, 0.2, 0.46, 16)), M(0xb9c3c7, { metalness: 0.5, roughness: 0.35 }))); g.add(mesh(G('f-label', () => new THREE.CylinderGeometry(0.205, 0.205, 0.28, 16)), M(0xef6f5e))); return g; },
  box: () => { const g = new THREE.Group(); g.add(mesh(G('f-box', () => new THREE.BoxGeometry(0.36, 0.5, 0.16)), M(0xf5b44a))); g.add(mesh(G('f-boxlabel', () => new THREE.BoxGeometry(0.24, 0.16, 0.17)), M(0xffffff), 0, 0.06, 0)); return g; },
  bottle: () => { const g = new THREE.Group(); g.add(mesh(G('f-bottle', () => new THREE.CylinderGeometry(0.15, 0.15, 0.42, 14)), M(0x7cc8f0, { transparent: true, opacity: 0.85 }))); g.add(mesh(G('f-neck', () => new THREE.CylinderGeometry(0.06, 0.13, 0.14, 12)), M(0x7cc8f0, { transparent: true, opacity: 0.85 }), 0, 0.28, 0)); g.add(mesh(G('f-cap', () => new THREE.CylinderGeometry(0.065, 0.065, 0.06, 12)), M(0x2bb3a3), 0, 0.37, 0)); return g; },
  jar: () => { const g = new THREE.Group(); g.add(mesh(G('f-jar', () => new THREE.CylinderGeometry(0.2, 0.2, 0.36, 14)), M(0xb5793f))); g.add(mesh(G('f-jarlid', () => new THREE.CylinderGeometry(0.21, 0.21, 0.08, 14)), M(0xef6f5e), 0, 0.22, 0)); return g; },
  bag: () => { const g = new THREE.Group(); const b = mesh(G('f-bag', () => new THREE.CylinderGeometry(0.18, 0.24, 0.5, 8)), M(0xe8d9b5)); g.add(b); g.add(mesh(G('f-bagtop', () => new THREE.ConeGeometry(0.18, 0.12, 8)), M(0xd8c59a), 0, 0.31, 0)); return g; },
};

export function foodModel(kind) {
  const g = (FOODS[kind] || FOODS.box)();
  g.name = `food:${kind}`;
  return g;
}

/* ---------------- thumbnails for cards ---------------- */

let thumbRenderer = null;
const thumbCache = new Map();
/** Render a food model to a PNG data URL (cached). Returns '' if WebGL isn't available. */
export function foodThumbnail(kind, size = 96) {
  const key = `${kind}|${size}`;
  if (thumbCache.has(key)) return thumbCache.get(key);
  try {
    if (!thumbRenderer) {
      thumbRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      thumbRenderer.setPixelRatio(1);
    }
    thumbRenderer.setSize(size, size, false);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x445544, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(2, 3, 2); scene.add(sun);
    const m = foodModel(kind); m.rotation.set(0.25, -0.6, 0); scene.add(m);
    const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 20); cam.position.set(0, 0.35, 1.9); cam.lookAt(0, 0.02, 0);
    thumbRenderer.render(scene, cam);
    const url = thumbRenderer.domElement.toDataURL('image/png');
    thumbCache.set(key, url);
    return url;
  } catch {
    thumbCache.set(key, '');
    return '';
  }
}
