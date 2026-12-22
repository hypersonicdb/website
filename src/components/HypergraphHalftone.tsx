'use client';

/**
 * HypergraphHalftone
 * Animowany hipergraf 3D (fakty = bloby, encje = punkty) z filtrem halftone.
 *
 * Wymagania: react >= 17, three >= 0.150
 *   npm i three
 *   npm i -D @types/three   (dla TypeScript)
 *
 * Użycie w React:
 *   <div style={{ width: '100%', height: 480 }}>
 *     <HypergraphHalftone />
 *   </div>
 *
 * Użycie bez Reacta (dowolny istniejący element):
 *   const hg = createHypergraph(document.getElementById('moj-div')!, { maxEntities: 120 });
 *   hg.update({ filter: false });
 *   hg.destroy();
 */

import { useEffect, useRef, type CSSProperties } from 'react';
import * as THREE from 'three';

/* ------------------------------------------------------------------ */
/* Typy i domyślne ustawienia                                          */
/* ------------------------------------------------------------------ */

export type HypergraphPhase = 'growing' | 'waiting' | 'forgetting';

export interface HypergraphStats {
  facts: number;
  entities: number;
  maxEntities: number;
  clusters: number;
  forgotten: number;
  phase: HypergraphPhase;
  /** sekundy do fali zapominania (gdy phase === 'waiting') */
  waitLeft: number;
  /** sekundy do końca fali (gdy phase === 'forgetting') */
  burstLeft: number;
}

export interface HypergraphOptions {
  /** Kolor tła / „papieru” między kropkami */
  background?: string;
  /** Kolor kropek tła (tylko z filtrem) */
  backgroundDots?: string;
  /** Kolor cieni blobów */
  shadow?: string;
  /** Kolor świateł i encji */
  light?: string;

  /** Filtr halftone; false = surowa scena 3D z fioletowym (paletowym) tintem */
  filter?: boolean;
  /** Promień kropki w px CSS */
  dotRadius?: number;
  /** Odstęp między kropkami w px CSS */
  dotGap?: number;
  /** Wielkość kropek tła 0–1 */
  backgroundDotLevel?: number;

  /** Limit encji, po którym startuje odliczanie do fali zapominania */
  maxEntities?: number;
  /** Mnożnik zapominania w trakcie fali */
  burstStrength?: number;
  /** Ile sekund czekać na limicie przed falą */
  burstDelay?: number;
  /** Ile sekund trwa fala */
  burstDuration?: number;
  /** Stałe zapominanie między falami (0 = brak) */
  forgetRate?: number;

  /** Sprężystość ruchu 0–2 */
  bounciness?: number;
  /** Grubość szyjki tulejki 0.15–1 */
  neck?: number;
  /** Siła przyciągania encji w fakcie */
  attraction?: number;
  /** Siła odpychania encji i klastrów bez połączenia */
  repulsion?: number;
  /** Tempo pojawiania się faktów */
  speed?: number;
  /** Szybkość orbity kamery (0 = stoi) */
  cameraSpeed?: number;
  /** Delikatny zoom na nowe bloby */
  zoomOnNew?: boolean;

  /** Pauza animacji */
  paused?: boolean;
  /** Maksymalny devicePixelRatio (wydajność) */
  maxPixelRatio?: number;
  /** Callback ze statystykami (~5× na sekundę) */
  onStats?: (stats: HypergraphStats) => void;
}

export const DEFAULT_OPTIONS: Required<Omit<HypergraphOptions, 'onStats'>> & Pick<HypergraphOptions, 'onStats'> = {
  background: '#1e011e',
  backgroundDots: '#3c083e',
  shadow: '#ed8bff',
  light: '#efc9ff',
  filter: true,
  dotRadius: 2,
  dotGap: 0,
  backgroundDotLevel: 0.25,
  maxEntities: 140,
  burstStrength: 6,
  burstDelay: 5,
  burstDuration: 2,
  forgetRate: 0,
  bounciness: 1.3,
  neck: 0.4,
  attraction: 1.3,
  repulsion: 1,
  speed: 1,
  cameraSpeed: 1,
  zoomOnNew: true,
  paused: false,
  maxPixelRatio: 2,
  onStats: undefined,
};

export interface HypergraphInstance {
  update(next: HypergraphOptions): void;
  reset(): void;
  destroy(): void;
}

/* ------------------------------------------------------------------ */
/* Wewnętrzne struktury                                                */
/* ------------------------------------------------------------------ */

interface GNode {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  born: number;
  refs: number;
  dying: number;
  mesh: THREE.Mesh;
  nb: Set<GNode>;
  cid: number;
}

interface GFact {
  members: GNode[];
  born: number;
  age: number;
  life: number;
  dying: number;
  lum: number;
  mat: THREE.MeshLambertMaterial;
  bulbs: THREE.Mesh[];
  tubes: THREE.Mesh[];
  edges: [number, number][];
}

interface Cluster {
  list: GNode[];
  cx: number; cy: number; cz: number;
  live: boolean;
}

/** Średni czas życia faktu (s) wg liczby encji – trójki żyją najdłużej. */
const LIFE: Record<number, number> = { 2: 14, 3: 30, 4: 13, 5: 8 };
/** Szanse na 0..5 istniejących encji w nowym fakcie. */
const OLD_W = [0.24, 0.38, 0.21, 0.11, 0.045, 0.015];
const R0 = 0.09;
const BOUND = 3.2;
const REST = 0.26;

function hexToVec3(hex: string): THREE.Vector3 {
  const c = new THREE.Color();
  // surowe wartości sRGB bez zarządzania kolorem – shadery piszą je wprost na ekran
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((ch) => ch + ch).join('') : h;
  const n = parseInt(full, 16);
  c.setRGB(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  return new THREE.Vector3(c.r, c.g, c.b);
}

function makeNeckGeo(neck: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    pts.push(new THREE.Vector2(neck + (1 - neck) * Math.pow(Math.abs(2 * t - 1), 2), t));
  }
  return new THREE.LatheGeometry(pts, 18);
}

function ease(x: number) {
  x = Math.min(1, Math.max(0, x));
  return 1 - Math.pow(1 - x, 3);
}

function randDir(): [number, number, number] {
  const u = Math.random() * 2 - 1;
  const a = Math.random() * Math.PI * 2;
  const s = Math.sqrt(1 - u * u);
  return [Math.cos(a) * s, u, Math.sin(a) * s];
}

function mst(m: GNode[]): [number, number][] {
  const k = m.length;
  const inT = new Array<boolean>(k).fill(false);
  inT[0] = true;
  const edges: [number, number][] = [];
  for (let s = 1; s < k; s++) {
    let bi = -1, bj = -1, bd = Infinity;
    for (let i = 0; i < k; i++) {
      if (!inT[i]) continue;
      for (let j = 0; j < k; j++) {
        if (inT[j]) continue;
        const d = (m[i].x - m[j].x) ** 2 + (m[i].y - m[j].y) ** 2 + (m[i].z - m[j].z) ** 2;
        if (d < bd) { bd = d; bi = i; bj = j; }
      }
    }
    inT[bj] = true;
    edges.push([bi, bj]);
  }
  return edges;
}

/* ------------------------------------------------------------------ */
/* Shadery                                                             */
/* ------------------------------------------------------------------ */

const VS = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const HALFTONE_FS = /* glsl */ `
  uniform sampler2D tDiffuse; uniform vec2 resolution; uniform float radius; uniform float gap;
  uniform vec3 paperCol; uniform vec3 bgDotCol; uniform float bgLevel; uniform vec3 darkCol; uniform vec3 lightCol;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * resolution;
    float cell = radius * 2.0 + gap;
    vec2 cR = (floor(p / cell) + 0.5) * cell;
    float best = 0.0, aMax = 0.0;
    for (int i = -1; i <= 1; i++) {
      for (int j = -1; j <= 1; j++) {
        vec2 q = cR + vec2(float(i), float(j)) * cell * 0.3;
        vec4 s = texture2D(tDiffuse, clamp(q / resolution, 0.0, 1.0));
        best = max(best, dot(s.rgb, vec3(0.299, 0.587, 0.114)) * s.a);
        aMax = max(aMax, s.a);
      }
    }
    float lum = clamp(best * 1.1, 0.0, 1.0);
    float objW = smoothstep(0.2, 0.6, aMax);
    float level = mix(bgLevel, max(lum, 0.05), objW);
    vec3 dotC = mix(bgDotCol, mix(darkCol, lightCol, smoothstep(0.15, 0.95, lum)), objW);
    float r = radius * sqrt(level);
    float mask = 1.0 - smoothstep(r - 1.0, r, distance(p, cR));
    gl_FragColor = vec4(mix(paperCol, dotC, mask), 1.0);
  }
`;

const TINT_FS = /* glsl */ `
  uniform sampler2D tDiffuse; uniform vec3 paperCol; uniform vec3 darkCol; uniform vec3 lightCol;
  varying vec2 vUv;
  void main() {
    vec4 s = texture2D(tDiffuse, vUv);
    float lum = clamp(dot(s.rgb, vec3(0.299, 0.587, 0.114)) * 1.1, 0.0, 1.0);
    vec3 c = lum < 0.35 ? mix(paperCol, darkCol, lum / 0.35) : mix(darkCol, lightCol, (lum - 0.35) / 0.65);
    gl_FragColor = vec4(mix(paperCol, c, s.a), 1.0);
  }
`;

/* ------------------------------------------------------------------ */
/* Silnik (bez Reacta) – można zamontować w dowolnym elemencie         */
/* ------------------------------------------------------------------ */

export function createHypergraph(container: HTMLElement, initial: HypergraphOptions = {}): HypergraphInstance {
  let opts = { ...DEFAULT_OPTIONS, ...initial };

  /* --- renderer --- */
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setClearColor(0x000000, 0);
  let dpr = Math.min(window.devicePixelRatio || 1, opts.maxPixelRatio);
  renderer.setPixelRatio(dpr);
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  container.appendChild(canvas);

  /* --- scena 3D --- */
  // od three r155 światła są „fizyczne” (bez mnożnika π) – wyrównujemy jasność
  const lightScale = parseInt(THREE.REVISION, 10) >= 155 ? Math.PI : 1;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x000000, 4.5, 12);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 60);
  scene.add(camera);
  const keyLight = new THREE.DirectionalLight(0xffffff, 0.9 * lightScale);
  keyLight.position.set(2, 3, 4);
  camera.add(keyLight);
  scene.add(new THREE.AmbientLight(0xffffff, 0.28 * lightScale));

  const sphereGeo = new THREE.SphereGeometry(1, 18, 12);
  const nodeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false });
  let neckValue = opts.neck;
  let neckGeo = makeNeckGeo(neckValue);
  const Yv = new THREE.Vector3(0, 1, 0);
  const tmp = new THREE.Vector3();

  /* --- post-processing --- */
  const rt = new THREE.WebGLRenderTarget(1, 1, { format: THREE.RGBAFormat });
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const shared = {
    tDiffuse: { value: rt.texture },
    resolution: { value: new THREE.Vector2(1, 1) },
    paperCol: { value: hexToVec3(opts.background) },
    darkCol: { value: hexToVec3(opts.shadow) },
    lightCol: { value: hexToVec3(opts.light) },
  };
  const halftoneUniforms = {
    ...shared,
    radius: { value: opts.dotRadius * dpr },
    gap: { value: opts.dotGap * dpr },
    bgDotCol: { value: hexToVec3(opts.backgroundDots) },
    bgLevel: { value: opts.backgroundDotLevel },
  };
  const halftoneMat = new THREE.ShaderMaterial({ uniforms: halftoneUniforms, vertexShader: VS, fragmentShader: HALFTONE_FS });
  const tintMat = new THREE.ShaderMaterial({ uniforms: shared, vertexShader: VS, fragmentShader: TINT_FS });
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(quadGeo, opts.filter ? halftoneMat : tintMat);
  const postScene = new THREE.Scene();
  postScene.add(quad);

  /* --- stan symulacji --- */
  let nodes: GNode[] = [];
  let facts: GFact[] = [];
  let clusters: Cluster[] = [];
  let T = 0, spawnT = 0, forgotten = 0;
  let fullT = 0, burstLeft = 0;
  let focusFact: GFact | null = null, focusT = 0;
  let camT = 0, camDist = 7.5, statsT = 0;
  const camTarget = new THREE.Vector3();
  const desired = new THREE.Vector3();

  const alive = () => nodes.filter((n) => n.dying < 0);

  function spawnNode(x: number, y: number, z: number): GNode {
    const mesh = new THREE.Mesh(sphereGeo, nodeMat);
    mesh.renderOrder = 1e7;
    mesh.scale.setScalar(0.001);
    scene.add(mesh);
    const n: GNode = { x, y, z, vx: 0, vy: 0, vz: 0, born: T, refs: 0, dying: -1, mesh, nb: new Set(), cid: -1 };
    nodes.push(n);
    return n;
  }

  function pickOldCount(max: number) {
    let sum = 0;
    for (let i = 0; i <= max; i++) sum += OLD_W[i];
    let r = Math.random() * sum;
    for (let i = 0; i <= max; i++) { r -= OLD_W[i]; if (r <= 0) return i; }
    return max;
  }

  function component(start: GNode): GNode[] {
    const seen = new Set<GNode>([start]);
    const st = [start];
    while (st.length) {
      const x = st.pop()!;
      x.nb.forEach((y) => { if (!seen.has(y) && y.dying < 0) { seen.add(y); st.push(y); } });
    }
    return [...seen];
  }

  function makeFact(members: GNode[]) {
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x000000 });
    const bulbs = members.map(() => { const m = new THREE.Mesh(sphereGeo, mat); scene.add(m); return m; });
    const tubes: THREE.Mesh[] = [];
    for (let e = 0; e < members.length - 1; e++) { const m = new THREE.Mesh(neckGeo, mat); scene.add(m); tubes.push(m); }
    members.forEach((n) => n.refs++);
    for (const a of members) for (const b of members) if (a !== b) a.nb.add(b);
    facts.push({
      members, born: T, age: 0,
      life: LIFE[members.length] * (0.8 + Math.random() * 0.4),
      dying: -1, lum: 0.3 + Math.random() * 0.22,
      mat, bulbs, tubes, edges: mst(members),
    });
  }

  function newFact() {
    const live = alive();
    const size = 2 + Math.floor(Math.random() * 4);
    const full = live.length >= opts.maxEntities;
    let nOld = pickOldCount(Math.min(size, live.length));
    if (full) nOld = Math.min(size, live.length);
    const members: GNode[] = [];

    if (nOld > 0) {
      const recent = live.slice(-40);
      const anchor = Math.random() < 0.6
        ? recent[Math.floor(Math.random() * recent.length)]
        : live[Math.floor(Math.random() * live.length)];
      members.push(anchor);
      const comp = component(anchor);
      while (members.length < nOld) {
        let cand: GNode | null = null;
        if (Math.random() < 0.04) {
          const other = live.filter((n) => !comp.includes(n) && !members.includes(n));
          if (other.length) cand = other[Math.floor(Math.random() * other.length)];
        }
        if (!cand) {
          const ref = members[Math.floor(Math.random() * members.length)];
          const pool = comp.filter((n) => !members.includes(n));
          if (!pool.length) {
            if (!full) break;
            const other = live.filter((n) => !members.includes(n));
            if (!other.length) break;
            cand = other[Math.floor(Math.random() * other.length)];
          } else {
            const d2 = (n: GNode) => (n.x - ref.x) ** 2 + (n.y - ref.y) ** 2 + (n.z - ref.z) ** 2;
            pool.sort((a, b) => d2(a) - d2(b));
            cand = pool[Math.floor(Math.pow(Math.random(), 2) * Math.min(pool.length, 6))];
          }
        }
        members.push(cand);
      }
    }

    if (!members.length) {
      const d = randDir(), r = 0.8 + Math.random() * 2.0;
      members.push(spawnNode(d[0] * r, d[1] * r, d[2] * r));
    }
    while (members.length < size && !full) {
      const ref = members[Math.floor(Math.random() * members.length)];
      const d = randDir(), dist = 0.6 + Math.random() * 0.35;
      members.push(spawnNode(ref.x + d[0] * dist, ref.y + d[1] * dist, ref.z + d[2] * dist));
    }
    if (members.length >= 2) makeFact(members);
  }

  function rebuildNeighbors() {
    for (const n of nodes) n.nb.clear();
    for (const f of facts) {
      if (f.dying >= 0) continue;
      for (const a of f.members) for (const b of f.members) if (a !== b) a.nb.add(b);
    }
  }

  function labelClusters() {
    for (const n of nodes) n.cid = -1;
    clusters = [];
    for (const n of nodes) {
      if (n.cid >= 0) continue;
      const id = clusters.length;
      const list = [n];
      n.cid = id;
      for (let i = 0; i < list.length; i++) {
        list[i].nb.forEach((y) => { if (y.cid < 0) { y.cid = id; list.push(y); } });
      }
      let cx = 0, cy = 0, cz = 0;
      for (const x of list) { cx += x.x; cy += x.y; cz += x.z; }
      clusters.push({ list, cx: cx / list.length, cy: cy / list.length, cz: cz / list.length, live: list.some((x) => x.dying < 0) });
    }
  }

  function disposeFact(f: GFact) {
    f.bulbs.forEach((m) => scene.remove(m));
    f.tubes.forEach((m) => scene.remove(m));
    f.mat.dispose();
  }

  function removeFact(f: GFact) {
    disposeFact(f);
    if (focusFact === f) focusFact = null;
    f.members.forEach((n) => { n.refs--; if (n.refs <= 0 && n.dying < 0) n.dying = T; });
  }

  function reset() {
    facts.forEach(disposeFact);
    nodes.forEach((n) => scene.remove(n.mesh));
    facts = []; nodes = []; clusters = [];
    spawnT = 0; forgotten = 0; fullT = 0; burstLeft = 0; focusFact = null;
  }

  function elastic(x: number) {
    x = Math.min(1, Math.max(0, x));
    if (x === 0 || x === 1) return x;
    const amp = 0.35 + 0.65 * Math.min(1, opts.bounciness);
    return 1 + amp * (Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * (2 * Math.PI) / 3));
  }

  function simulate() {
    const { repulsion: repel, attraction: attract, bounciness: bounce } = opts;

    // odpychanie encji bez wspólnego faktu + minimalny dystans dla połączonych
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        let dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        let f = 0;
        if (a.nb.has(b)) { if (d2 < 0.045) f = 0.00015 / (d2 + 0.004); }
        else if (d2 < 1.0) f = repel * 0.0007 / (d2 + 0.02) * (1 - d2);
        if (f === 0) continue;
        const d = Math.sqrt(d2) + 1e-4;
        dx /= d; dy /= d; dz /= d;
        a.vx += dx * f; a.vy += dy * f; a.vz += dz * f;
        b.vx -= dx * f; b.vy -= dy * f; b.vz -= dz * f;
      }
    }

    // odpychanie całych klastrów
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const A = clusters[i], B = clusters[j];
        let dx = A.cx - B.cx, dy = A.cy - B.cy, dz = A.cz - B.cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 9) continue;
        const d = Math.sqrt(d2) + 1e-4;
        const f = repel * 0.0035 / (d2 + 0.25) * (1 - d2 / 9);
        dx /= d; dy /= d; dz /= d;
        for (const n of A.list) { n.vx += dx * f; n.vy += dy * f; n.vz += dz * f; }
        for (const n of B.list) { n.vx -= dx * f; n.vy -= dy * f; n.vz -= dz * f; }
      }
    }

    // sprężyny faktów (po drzewie MST) + ściąganie do środka faktu
    const stiff = 0.045 + 0.035 * bounce;
    for (const f of facts) {
      const m = f.members;
      f.edges = mst(m);
      let k = attract * Math.min(1, (T - f.born) / 0.15);
      if (f.dying >= 0) k *= 1 - ease((T - f.dying) / 0.9);
      if (k <= 0) continue;
      for (const [i, j] of f.edges) {
        const a = m[i], b = m[j];
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        const d = Math.hypot(dx, dy, dz) + 1e-4;
        const s = stiff * k * (d - REST) / d;
        a.vx += dx * s; a.vy += dy * s; a.vz += dz * s;
        b.vx -= dx * s; b.vy -= dy * s; b.vz -= dz * s;
      }
      let cx = 0, cy = 0, cz = 0;
      for (const n of m) { cx += n.x; cy += n.y; cz += n.z; }
      cx /= m.length; cy /= m.length; cz /= m.length;
      const rest = 0.13 * Math.sqrt(m.length);
      for (const n of m) {
        const dx = cx - n.x, dy = cy - n.y, dz = cz - n.z;
        const d = Math.hypot(dx, dy, dz) + 1e-4;
        if (d > rest) { const s = 0.012 * k * (d - rest) / d; n.vx += dx * s; n.vy += dy * s; n.vz += dz * s; }
      }
    }

    // integracja
    const damp = 0.82 + 0.09 * bounce;
    for (const n of nodes) {
      n.vx -= n.x * 0.00008; n.vy -= n.y * 0.00008; n.vz -= n.z * 0.00008;
      const r = Math.hypot(n.x, n.y, n.z);
      if (r > BOUND) { const s = -(r - BOUND) * 0.05 / r; n.vx += n.x * s; n.vy += n.y * s; n.vz += n.z * s; }
      n.vx *= damp; n.vy *= damp; n.vz *= damp;
      const v = Math.hypot(n.vx, n.vy, n.vz);
      if (v > 0.09) { n.vx *= 0.09 / v; n.vy *= 0.09 / v; n.vz *= 0.09 / v; }
      n.x += n.vx; n.y += n.vy; n.z += n.vz;
    }
  }

  function updateMeshes() {
    for (const f of facts) {
      const out = f.dying >= 0 ? 1 - ease((T - f.dying) / 0.9) : 1;
      const strength = Math.max(0, 1 - f.age / f.life);
      const mem = 0.55 + 0.45 * Math.sqrt(f.dying >= 0 ? 0 : strength);
      const R = R0 * mem * Math.max(0.001, elastic((T - f.born) / 0.9) * out);
      const m = f.members;
      for (let i = 0; i < m.length; i++) {
        f.bulbs[i].position.set(m[i].x, m[i].y, m[i].z);
        f.bulbs[i].scale.setScalar(R);
      }
      for (let e = 0; e < f.edges.length; e++) {
        const a = m[f.edges[e][0]], b = m[f.edges[e][1]], t = f.tubes[e];
        tmp.set(b.x - a.x, b.y - a.y, b.z - a.z);
        const len = Math.max(0.001, tmp.length());
        t.position.set(a.x, a.y, a.z);
        t.quaternion.setFromUnitVectors(Yv, tmp.divideScalar(len));
        t.scale.set(R, len, R);
      }
      const flash = Math.exp(-(T - f.born) * 1.3);
      f.mat.color.setScalar(f.lum * (0.45 + 0.55 * mem) * Math.max(0.2, out));
      f.mat.emissive.setScalar(0.7 * flash * out);
    }
    for (const n of nodes) {
      let s = elastic((T - n.born) / 0.6);
      if (n.dying >= 0 && n.refs <= 0) s *= 1 - ease((T - n.dying) / 0.4);
      n.mesh.position.set(n.x, n.y, n.z);
      n.mesh.scale.setScalar(0.026 * Math.max(0.001, s));
    }
  }

  function updateCamera(dt: number) {
    focusT += dt;
    if (focusT > 3.2) {
      focusT = 0;
      const lv = facts.filter((f) => f.dying < 0);
      focusFact = lv.length ? lv[lv.length - 1] : null;
    }
    desired.set(0, 0, 0);
    let wantDist = 7.5;
    if (opts.zoomOnNew && focusFact && focusFact.dying < 0) {
      const m = focusFact.members;
      for (const n of m) { desired.x += n.x; desired.y += n.y; desired.z += n.z; }
      desired.multiplyScalar(0.7 / m.length);
      wantDist = 5.9;
    }
    const k = 1 - Math.exp(-dt * 1.2);
    camTarget.lerp(desired, k);
    camDist += (wantDist - camDist) * k;

    camT += dt * opts.cameraSpeed;
    const ang = camT * 0.16;
    const D = camDist + Math.sin(camT * 0.21) * 0.4;
    const el = 0.12 + Math.sin(camT * 0.13) * 0.22;
    camera.position.set(
      camTarget.x + Math.sin(ang) * Math.cos(el) * D,
      camTarget.y + Math.sin(el) * D,
      camTarget.z + Math.cos(ang) * Math.cos(el) * D,
    );
    camera.lookAt(camTarget);
  }

  function step(dt: number) {
    T += dt;
    spawnT += dt * opts.speed;
    while (spawnT > 0.7) { spawnT -= 0.7; newFact(); }

    // fale zapominania
    const liveN = nodes.reduce((c, n) => c + (n.dying < 0 ? 1 : 0), 0);
    let rate: number;
    if (burstLeft > 0) {
      burstLeft -= dt;
      rate = opts.burstStrength;
    } else {
      rate = opts.forgetRate;
      if (liveN >= opts.maxEntities) {
        fullT += dt;
        if (fullT >= opts.burstDelay) { burstLeft = opts.burstDuration; fullT = 0; }
      } else fullT = 0;
    }
    for (const f of facts) {
      if (f.dying >= 0) continue;
      f.age += dt * rate;
      if (f.age > f.life) { f.dying = T; forgotten++; }
    }
    for (let i = facts.length - 1; i >= 0; i--) {
      const f = facts[i];
      if (f.dying >= 0 && T - f.dying > 0.9) { removeFact(f); facts.splice(i, 1); }
    }
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (n.dying >= 0 && n.refs <= 0 && T - n.dying > 0.4) { scene.remove(n.mesh); nodes.splice(i, 1); }
    }

    rebuildNeighbors();
    labelClusters();
    simulate();
    updateMeshes();
    updateCamera(dt);

    if (opts.onStats) {
      statsT += dt;
      if (statsT > 0.2) {
        statsT = 0;
        const phase: HypergraphPhase = burstLeft > 0 ? 'forgetting' : liveN >= opts.maxEntities ? 'waiting' : 'growing';
        opts.onStats({
          facts: facts.filter((f) => f.dying < 0).length,
          entities: liveN,
          maxEntities: opts.maxEntities,
          clusters: clusters.filter((c) => c.live).length,
          forgotten,
          phase,
          waitLeft: phase === 'waiting' ? Math.max(0, opts.burstDelay - fullT) : 0,
          burstLeft: Math.max(0, burstLeft),
        });
      }
    }
  }

  function render() {
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(postScene, postCam);
  }

  /* --- rozmiar --- */
  function resize() {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    dpr = Math.min(window.devicePixelRatio || 1, opts.maxPixelRatio);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    rt.setSize(Math.round(w * dpr), Math.round(h * dpr));
    shared.resolution.value.set(Math.round(w * dpr), Math.round(h * dpr));
    halftoneUniforms.radius.value = opts.dotRadius * dpr;
    halftoneUniforms.gap.value = opts.dotGap * dpr;
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  /* --- pętla, pauza poza ekranem --- */
  let visible = true;
  const io = new IntersectionObserver((entries) => { visible = entries[0]?.isIntersecting ?? true; });
  io.observe(container);

  // ograniczony ruch: zbuduj graf z góry i pokaż go jako nieruchomy obraz
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (let i = 0; i < 600; i++) step(1 / 30);
    opts.paused = true;
  }

  let raf = 0;
  let last = performance.now();
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!visible || document.hidden) return;
    if (!opts.paused) step(dt);
    render();
  };
  raf = requestAnimationFrame(loop);

  /* --- API --- */
  function update(next: HypergraphOptions) {
    opts = { ...opts, ...next };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) opts.paused = true;
    shared.paperCol.value.copy(hexToVec3(opts.background));
    shared.darkCol.value.copy(hexToVec3(opts.shadow));
    shared.lightCol.value.copy(hexToVec3(opts.light));
    halftoneUniforms.bgDotCol.value.copy(hexToVec3(opts.backgroundDots));
    halftoneUniforms.bgLevel.value = opts.backgroundDotLevel;
    halftoneUniforms.radius.value = opts.dotRadius * dpr;
    halftoneUniforms.gap.value = opts.dotGap * dpr;
    quad.material = opts.filter ? halftoneMat : tintMat;
    if (opts.neck !== neckValue) {
      neckValue = opts.neck;
      const old = neckGeo;
      neckGeo = makeNeckGeo(neckValue);
      facts.forEach((f) => f.tubes.forEach((t) => { t.geometry = neckGeo; }));
      old.dispose();
    }
    if (Math.min(window.devicePixelRatio || 1, opts.maxPixelRatio) !== dpr) resize();
  }

  function destroy() {
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    reset();
    sphereGeo.dispose();
    neckGeo.dispose();
    nodeMat.dispose();
    quadGeo.dispose();
    halftoneMat.dispose();
    tintMat.dispose();
    rt.dispose();
    renderer.dispose();
    if (canvas.parentElement === container) container.removeChild(canvas);
  }

  return { update, reset, destroy };
}

/* ------------------------------------------------------------------ */
/* Komponent React                                                     */
/* ------------------------------------------------------------------ */

export interface HypergraphHalftoneProps extends HypergraphOptions {
  className?: string;
  style?: CSSProperties;
  /** Zmień wartość (np. licznik), żeby zrestartować graf */
  resetKey?: unknown;
}

export default function HypergraphHalftone({ className, style, resetKey, ...options }: HypergraphHalftoneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const instRef = useRef<HypergraphInstance | null>(null);
  const optsRef = useRef(options);
  optsRef.current = options;

  // montowanie / odmontowanie silnika
  useEffect(() => {
    if (!hostRef.current) return;
    const inst = createHypergraph(hostRef.current, optsRef.current);
    instRef.current = inst;
    return () => {
      inst.destroy();
      instRef.current = null;
    };
  }, []);

  // przekazywanie zmian propsów bez restartu animacji
  useEffect(() => {
    instRef.current?.update(options);
  });

  // restart na żądanie
  const firstReset = useRef(true);
  useEffect(() => {
    if (firstReset.current) { firstReset.current = false; return; }
    instRef.current?.reset();
  }, [resetKey]);

  return (
    <div
      ref={hostRef}
      className={className}
      style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', ...style }}
    />
  );
}
