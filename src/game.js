/* ============================================================================
   COREKEEPER — Z-Axis Awards (Gaming track)
   A 3D arena-defense game. All AI-generated 3D models came from Meshy.
   Vanilla three.js (r160), no build step.
   ========================================================================== */

import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { EffectComposer } from '../vendor/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/postprocessing/OutputPass.js';

/* ---------------------------------------------------------------- constants */
const CFG = {
  arena: 22,
  coreRadius: 3.1,
  coreHp: 100,
  coreRegen: 0.9,          // % per second while no enemy touches it
  playerHp: 100,
  playerSpeed: 12.0,
  playerRadius: 0.85,
  dashSpeed: 48,
  dashTime: 0.16,
  dashCd: 2.3,
  fireCd: 0.30,
  bulletSpeed: 52,
  bulletDmg: 14,
  autoRange: 25,
  odNeed: 12,
  odTime: 7.0,
  waveBreak: 3.2,
};

const IS_TOUCH = window.matchMedia('(pointer: coarse)').matches;
window.__errors = [];
window.addEventListener('error', (e) => {
  window.__errors.push(String(e.message) + ' @ ' + (e.filename || '') + ':' + (e.lineno || 0));
  const box = document.getElementById('errbox') || (() => {
    const d = document.createElement('div');
    d.id = 'errbox';
    d.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;max-width:80vw;padding:8px 10px;border-radius:8px;' +
      'background:rgba(120,0,20,.9);color:#fff;font:12px/1.4 monospace;white-space:pre-wrap;pointer-events:none;';
    document.body.appendChild(d);
    return d;
  })();
  box.textContent = window.__errors.slice(-3).join('\n');
});
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const $ = (id) => document.getElementById(id);

/* -------------------------------------------------------------------- audio */
const Audio2 = (() => {
  let ctx = null, master = null, muted = false;
  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.32;
    master.connect(ctx.destination);
    return ctx;
  }
  function tone({ freq = 440, freq2 = null, dur = 0.12, type = 'sine', vol = 0.4, delay = 0 }) {
    const c = ensure(); if (!c || muted) return;
    const t0 = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (freq2) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq2), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function noise({ dur = 0.2, vol = 0.3, hp = 400, lp = 4000, delay = 0 }) {
    const c = ensure(); if (!c || muted) return;
    const t0 = c.currentTime + delay;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(); src.buffer = buf;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = (hp + lp) / 2; bp.Q.value = 0.8;
    const g = c.createGain(); g.gain.value = vol;
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(t0);
  }
  return {
    unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); },
    toggle() { muted = !muted; return muted; },
    get muted() { return muted; },
    shoot() { tone({ freq: 880, freq2: 420, dur: 0.07, type: 'square', vol: 0.10 }); },
    hit() { noise({ dur: 0.06, vol: 0.10, hp: 900, lp: 5200 }); },
    kill() { tone({ freq: 300, freq2: 90, dur: 0.16, type: 'sawtooth', vol: 0.13 }); noise({ dur: 0.12, vol: 0.09, hp: 200, lp: 1800 }); },
    pickup() { tone({ freq: 720, dur: 0.08, type: 'triangle', vol: 0.12 }); tone({ freq: 1080, dur: 0.10, type: 'triangle', vol: 0.10, delay: 0.06 }); },
    dash() { noise({ dur: 0.22, vol: 0.16, hp: 250, lp: 2600 }); },
    hurt() { tone({ freq: 180, freq2: 60, dur: 0.22, type: 'sawtooth', vol: 0.20 }); },
    coreHit() { tone({ freq: 120, freq2: 50, dur: 0.20, type: 'sine', vol: 0.24 }); },
    wave() { tone({ freq: 520, dur: 0.14, type: 'triangle', vol: 0.14 }); tone({ freq: 780, dur: 0.18, type: 'triangle', vol: 0.12, delay: 0.1 }); },
    over() { tone({ freq: 320, freq2: 60, dur: 0.9, type: 'sawtooth', vol: 0.20 }); },
    od() { tone({ freq: 440, dur: 0.1, type: 'square', vol: 0.12 }); tone({ freq: 660, dur: 0.1, type: 'square', vol: 0.12, delay: 0.07 }); tone({ freq: 990, dur: 0.24, type: 'square', vol: 0.12, delay: 0.14 }); },
  };
})();

/* --------------------------------------------------------------- asset data */
const MODELS = [
  { key: 'mech',    url: 'assets/mech.glb',    height: 3.60, face: 0, emissive: 0.22 },
  { key: 'crawler', url: 'assets/crawler.glb', height: 2.15, face: 0, emissive: 0.10 },
  { key: 'core',    url: 'assets/core.glb',    height: 6.00, face: 0, emissive: 0.38 },
];

/* ------------------------------------------------------------ renderer/scene */
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !IS_TOUCH, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, IS_TOUCH ? 1.75 : 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04060e);
scene.fog = new THREE.FogExp2(0x04060e, 0.0055);

const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.5, 900);
camera.position.set(0, 36, 30);

/* post-processing: soft bloom for the neon look */
let composer = null;
let bloomPass = null;
function buildComposer() {
  if (composer) {
    composer.dispose?.();
  }
  composer = new EffectComposer(renderer);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.42, 0.5, 0.9);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
}
buildComposer();

/* survive a lost GPU context instead of freezing on a blank frame */
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  if (game.mode === 'playing') { game.mode = 'paused'; showScreen('pausescreen'); }
});
canvas.addEventListener('webglcontextrestored', () => {
  buildComposer();
  if (game.mode === 'paused') { game.mode = 'playing'; setScreen(null); }
});

/* soft image based lighting so the AI models' PBR materials read well */
{
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  pmrem.dispose();
}

const hemi = new THREE.HemisphereLight(0x9ecbff, 0x0a1526, 0.62);
scene.add(hemi);

const fill = new THREE.DirectionalLight(0x8fb4ff, 0.38);
fill.position.set(-12, 20, 24);
scene.add(fill);

const sun = new THREE.DirectionalLight(0xcfe6ff, 1.95);
sun.position.set(20, 34, 16);
sun.castShadow = true;
sun.shadow.mapSize.set(IS_TOUCH ? 1024 : 2048, IS_TOUCH ? 1024 : 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 110;
const sc = 34;
sun.shadow.camera.left = -sc; sun.shadow.camera.right = sc;
sun.shadow.camera.top = sc; sun.shadow.camera.bottom = -sc;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(sun.target);

const rim = new THREE.DirectionalLight(0x6b8bff, 0.55);
rim.position.set(-24, 14, -20);
scene.add(rim);

/* --------------------------------------------------------------- textures */
function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const s = 128;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, inner); grd.addColorStop(0.35, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, outer);
  g.fillStyle = grd; g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const GLOW_TEX = radialTexture();

function hexTexture() {
  const s = 512;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  g.fillStyle = '#1c2740'; g.fillRect(0, 0, s, s);
  // subtle noise
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = `rgba(${Math.random() * 60 + 40 | 0},${Math.random() * 70 + 60 | 0},${Math.random() * 90 + 80 | 0},0.05)`;
    g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
  // hex grid
  const r = 30;
  g.strokeStyle = 'rgba(130,255,235,0.26)';
  g.lineWidth = 1.4;
  for (let row = -1; row < 12; row++) {
    for (let col = -1; col < 12; col++) {
      const cx = col * r * 1.732 + (row % 2 ? r * 0.866 : 0);
      const cy = row * r * 1.5;
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 180 * (60 * k);
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        k ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.closePath(); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 6);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

/* ------------------------------------------------------------ fallback mesh */
function fallbackModel(key) {
  const g = new THREE.Group();
  const mat = (c, e = 0x000000, ee = 0) => new THREE.MeshStandardMaterial({ color: c, emissive: e, emissiveIntensity: ee, roughness: 0.45, metalness: 0.55 });
  if (key === 'mech') {
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 0.7, 6, 12), mat(0x7f8ea3));
    body.position.y = 1.35; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), mat(0xbfd4e6, 0x5ff0d0, 1.4));
    head.position.y = 1.95; g.add(head);
    const legGeo = new THREE.CapsuleGeometry(0.16, 0.7, 4, 8);
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, mat(0x5b6b80));
      leg.position.set(0.24 * sx, 0.55, 0); g.add(leg);
    }
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 1.1), mat(0x93a6bb, 0x8b7bff, 0.6));
    gun.position.set(0.42, 1.35, 0.55); g.add(gun);
  } else if (key === 'crawler') {
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), mat(0x3b2b52, 0x8b2bff, 0.5));
    body.position.y = 0.75; g.add(body);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), mat(0xff3355, 0xff2255, 2.2));
    eye.position.set(0, 0.85, 0.48); g.add(eye);
    const legGeo = new THREE.CapsuleGeometry(0.07, 0.6, 3, 6);
    for (let i = 0; i < 6; i++) {
      const leg = new THREE.Mesh(legGeo, mat(0x241a33));
      const a = (i / 6) * TAU;
      leg.position.set(Math.cos(a) * 0.5, 0.4, Math.sin(a) * 0.5);
      leg.rotation.z = Math.cos(a) * 0.8; leg.rotation.x = Math.sin(a) * 0.8;
      g.add(leg);
    }
  } else if (key === 'core') {
    const c1 = new THREE.Mesh(new THREE.OctahedronGeometry(1.5, 0), new THREE.MeshStandardMaterial({
      color: 0x66ffe0, emissive: 0x2ff0c8, emissiveIntensity: 2.0, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.92,
    }));
    c1.position.y = 2.6; g.add(c1);
    const cage = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.09, 8, 48), mat(0x39536b, 0x5ff0d0, 0.8));
    cage.position.y = 2.6; cage.rotation.x = Math.PI / 2.4; g.add(cage);
  } else if (key === 'crystal') {
    const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), new THREE.MeshStandardMaterial({
      color: 0xb69dff, emissive: 0x8b7bff, emissiveIntensity: 2.0, roughness: 0.1, metalness: 0.1,
    }));
    c.position.y = 0.5; g.add(c);
  } else {
    const stone = new THREE.MeshStandardMaterial({ color: 0x2c3a4f, roughness: 0.92, metalness: 0.12, flatShading: true });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.78, 4.4, 6, 1), stone);
    shaft.position.y = 2.2; shaft.rotation.y = Math.PI / 6; g.add(shaft);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.5, 0.5, 6, 1), stone);
    cap.position.y = 4.5; cap.rotation.y = Math.PI / 6; g.add(cap);
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.2, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x2ff0c8, emissive: 0x2ff0c8, emissiveIntensity: 2.4 }));
    seam.position.set(0, 2.3, 0.6);
    g.add(seam);
    for (const [x, z, s] of [[0.55, 0.35, 0.4], [-0.5, -0.4, 0.28], [0.15, -0.6, 0.22]]) {
      const chunk = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), stone);
      chunk.position.set(x, s * 0.6, z);
      chunk.rotation.set(rand(0, TAU), rand(0, TAU), 0);
      g.add(chunk);
    }
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0),
      new THREE.MeshStandardMaterial({ color: 0xb69dff, emissive: 0x8b7bff, emissiveIntensity: 2.2 }));
    shard.position.y = 5.1;
    g.add(shard);
  }
  return g;
}

/* ------------------------------------------------------------ world objects */
const world = new THREE.Group();
scene.add(world);

const coreGroup = new THREE.Group();
const playerGroup = new THREE.Group();
const playerLight = new THREE.PointLight(0xa9d8ff, 1.4, 11, 2);
playerLight.position.set(0, 3.4, 0);
playerGroup.add(playerLight);
coreGroup.position.set(0, 0, 0);
world.add(coreGroup, playerGroup);

/* platform */
const platMat = new THREE.MeshStandardMaterial({ map: hexTexture(), color: 0xffffff, roughness: 0.68, metalness: 0.32 });
const platform = new THREE.Mesh(new THREE.CylinderGeometry(CFG.arena + 1.2, CFG.arena + 4.0, 3.2, 96, 1), platMat);
platform.position.y = -1.6;
platform.receiveShadow = true;
world.add(platform);

const under = new THREE.Mesh(
  new THREE.CylinderGeometry(CFG.arena + 4.0, CFG.arena + 1.2, 5.0, 96, 1),
  new THREE.MeshStandardMaterial({ color: 0x101826, roughness: 0.9, metalness: 0.3 })
);
under.position.y = -5.7;
world.add(under);

/* glowing rim */
const rimMat = new THREE.MeshStandardMaterial({ color: 0x0d1b24, emissive: 0x35e0c0, emissiveIntensity: 1.5, roughness: 0.4, metalness: 0.6 });
const rimRing = new THREE.Mesh(new THREE.TorusGeometry(CFG.arena + 1.15, 0.22, 8, 128), rimMat);
rimRing.rotation.x = Math.PI / 2; rimRing.position.y = 0.02;
world.add(rimRing);

const rimRing2 = new THREE.Mesh(new THREE.TorusGeometry(CFG.arena + 3.9, 0.12, 8, 128), rimMat.clone());
rimRing2.material.emissiveIntensity = 0.7;
rimRing2.rotation.x = Math.PI / 2; rimRing2.position.y = -3.4;
world.add(rimRing2);

/* ground glow decals */
function decal(radius, color, opacity, y = 0.03) {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 64),
    new THREE.MeshBasicMaterial({ map: GLOW_TEX, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2; m.position.y = y;
  world.add(m);
  return m;
}
const coreGlow = decal(11, 0x2fe6c8, 0.22);

/* pedestal (two-step dais) */
const metalDark = new THREE.MeshStandardMaterial({ color: 0x141c29, roughness: 0.5, metalness: 0.85 });
const metalMid = new THREE.MeshStandardMaterial({ color: 0x1e2b3d, roughness: 0.42, metalness: 0.8 });
const dais1 = new THREE.Mesh(new THREE.CylinderGeometry(5.3, 6.3, 0.55, 64, 1), metalDark);
dais1.position.y = 0.27; dais1.receiveShadow = true; dais1.castShadow = true;
world.add(dais1);
const dais2 = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4.2, 0.95, 64, 1), metalMid);
dais2.position.y = 0.98; dais2.receiveShadow = true; dais2.castShadow = true;
world.add(dais2);

const pedRing = new THREE.Mesh(new THREE.TorusGeometry(5.35, 0.075, 8, 96),
  new THREE.MeshStandardMaterial({ color: 0x2ff0c8, emissive: 0x2ff0c8, emissiveIntensity: 2.6 }));
pedRing.rotation.x = Math.PI / 2; pedRing.position.y = 0.56;
world.add(pedRing);

const pedRing2 = new THREE.Mesh(new THREE.TorusGeometry(3.56, 0.055, 8, 96),
  new THREE.MeshStandardMaterial({ color: 0x8b7bff, emissive: 0x8b7bff, emissiveIntensity: 2.2 }));
pedRing2.rotation.x = Math.PI / 2; pedRing2.position.y = 1.47;
world.add(pedRing2);

/* concentric arena rings for scale */
for (const [r, op] of [[10, 0.30], [16, 0.20], [22, 0.14]]) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.06, r + 0.06, 128),
    new THREE.MeshBasicMaterial({ color: 0x5ff0d0, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02;
  world.add(ring);
}

/* energy conduits from the dais to the rim */
for (let i = 0; i < 8; i++) {
  const a = (i / 8) * TAU + 0.2;
  const len = CFG.arena + 0.4 - 6.4;
  const c = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.02, len),
    new THREE.MeshBasicMaterial({ color: 0x2ff0c8, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
  c.position.set(Math.cos(a) * (6.4 + len / 2), 0.015, Math.sin(a) * (6.4 + len / 2));
  c.rotation.y = -a + Math.PI / 2;
  world.add(c);
}

/* keep the arena's image-based lighting low so the neon reads against dark metal */
world.traverse((o) => {
  if (o.isMesh && o.material && o.material.isMeshStandardMaterial) o.material.envMapIntensity = 0.26;
});

/* player marker ring */
const playerRing = new THREE.Mesh(new THREE.RingGeometry(0.78, 1.02, 40),
  new THREE.MeshBasicMaterial({ color: 0x8ef7e2, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
playerRing.rotation.x = -Math.PI / 2;
playerRing.position.y = 0.035;
world.add(playerRing);

/* drifting dust motes */
const dust = (() => {
  const N = IS_TOUCH ? 220 : 420;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = rand(0, TAU), r = Math.sqrt(Math.random()) * (CFG.arena + 4);
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = rand(0.2, 9);
    pos[i * 3 + 2] = Math.sin(a) * r;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({
    color: 0x7ff5e0, size: 0.14, sizeAttenuation: true, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  world.add(p);
  return { points: p, base: pos.slice() };
})();

/* core light */
const coreLight = new THREE.PointLight(0x4ff0d8, 2.1, 60, 2);
coreLight.position.set(0, 8.4, 0);
world.add(coreLight);

/* core halo sprite */
const coreHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_TEX, color: 0x54ffe0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
coreHalo.scale.set(13, 13, 1); coreHalo.position.set(0, 8.1, 0);
world.add(coreHalo);

/* stars */
{
  const N = IS_TOUCH ? 1400 : 2600;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const r = rand(150, 420);
    const th = rand(0, TAU), ph = Math.acos(rand(-0.35, 1));
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = r * Math.cos(ph) * 0.75;
    pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    c.setHSL(rand(0.45, 0.62), rand(0.2, 0.7), rand(0.6, 0.95));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 2.1, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false })));
}

/* floating debris */
const debris = [];
{
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x2b3a4d, roughness: 0.95, metalness: 0.15, flatShading: true });
  for (let i = 0; i < 46; i++) {
    const m = new THREE.Mesh(geo, mat);
    const a = rand(0, TAU), r = rand(CFG.arena + 8, CFG.arena + 55);
    m.position.set(Math.cos(a) * r, rand(-26, 14), Math.sin(a) * r);
    const s = rand(0.6, 4.2); m.scale.set(s, s * rand(0.6, 1.4), s);
    m.rotation.set(rand(0, TAU), rand(0, TAU), rand(0, TAU));
    m.userData.spin = new THREE.Vector3(rand(-0.1, 0.1), rand(-0.1, 0.1), rand(-0.1, 0.1));
    scene.add(m); debris.push(m);
  }
}

/* nebula sprites for depth */
{
  const neb = [0x1b2a6b, 0x3a1b5e, 0x0d3b46];
  for (let i = 0; i < 12; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: GLOW_TEX, color: neb[i % 3], transparent: true, opacity: rand(0.05, 0.13),
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    const a = rand(0, TAU), r = rand(160, 340);
    s.position.set(Math.cos(a) * r, rand(-60, 90), Math.sin(a) * r);
    const sc2 = rand(120, 320); s.scale.set(sc2, sc2, 1);
    scene.add(s);
  }
}

/* ------------------------------------------------------------------- models */
const models = {};
const loader = new GLTFLoader();

function prepModel(root, spec) {
  const targetHeight = spec.height;
  const face = spec.face || 0;
  const holder = new THREE.Group();
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3(); box.getSize(size);
  const s = targetHeight / Math.max(size.y, 1e-4);
  root.scale.setScalar(s);
  root.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(root);
  const c = new THREE.Vector3(); box2.getCenter(c);
  root.position.x -= c.x;
  root.position.z -= c.z;
  root.position.y -= box2.min.y;
  root.rotation.y += face;
  holder.add(root);
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          m.envMapIntensity = 0.55;
          if (m.map) {
            m.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
            if (spec.emissive) {
              m.emissiveMap = m.map;
              m.emissive = new THREE.Color(0xffffff);
              m.emissiveIntensity = spec.emissive;
            }
          }
        }
      }
    }
  });
  return holder;
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout: ' + label)), ms)),
  ]);
}

async function loadModel(spec) {
  const gltf = await withTimeout(loader.loadAsync(spec.url, (e) => {}), 25000, spec.key);
  const root = gltf.scene || gltf.scenes[0];
  const h = prepModel(root, spec);
  h.userData.raw = root;
  return h;
}

/* templates used for instantiation */
const templates = {};

/* --------------------------------------------------------------- game state */
const game = {
  mode: 'loading',           // loading | menu | playing | paused | over
  score: 0,
  best: Number(localStorage.getItem('corekeeper.best') || 0),
  kills: 0,
  wave: 0,
  combo: 1,
  comboTimer: 0,
  od: 0,
  odActive: 0,
  time: 0,
  shake: 0,
  hitFlash: 0,
};

const core = { hp: CFG.coreHp, maxHp: CFG.coreHp, group: coreGroup, radius: CFG.coreRadius, hurt: 0, touched: 0 };

const player = {
  group: playerGroup,
  pos: new THREE.Vector3(0, 0, 12),
  vel: new THREE.Vector3(),
  hp: CFG.playerHp,
  maxHp: CFG.playerHp,
  radius: CFG.playerRadius,
  facing: Math.PI,
  fireTimer: 0,
  dashCd: 0,
  dashTime: 0,
  dashDir: new THREE.Vector3(0, 0, -1),
  invuln: 0,
  hurt: 0,
  model: null,
  walkPhase: 0,
};

const enemies = [];
const bullets = [];
const pickups = [];
const particles = [];
const rings = [];

/* ------------------------------------------------------------------- fx pool */
const FX = (() => {
  const bulletGeo = new THREE.SphereGeometry(0.17, 8, 8);
  const bulletMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x66ffe6, emissiveIntensity: 3.4, roughness: 0.3, metalness: 0 });
  const bulletGlowMat = new THREE.SpriteMaterial({ map: GLOW_TEX, color: 0x66ffe6, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9 });

  const particleGeo = new THREE.SphereGeometry(0.1, 6, 6);
  const particleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x99ffe8, emissiveIntensity: 2.6, roughness: 0.4 });

  const ringGeo = new THREE.RingGeometry(0.82, 1.0, 48);

  return {
    spawnBullet(from, dir, dmg, pierce = false) {
      const mesh = new THREE.Mesh(bulletGeo, bulletMat);
      const glow = new THREE.Sprite(bulletGlowMat);
      glow.scale.set(1.5, 1.5, 1);
      mesh.add(glow);
      mesh.position.copy(from);
      scene.add(mesh);
      bullets.push({ mesh, pos: from.clone(), vel: dir.clone().multiplyScalar(CFG.bulletSpeed), life: 1.1, dmg, pierce, radius: 0.34 });
    },
    sparks(pos, color = 0x8fffe8, count = 8, power = 7, size = 1) {
      for (let i = 0; i < count; i++) {
        if (particles.length > 260) break;
        let p = particles.find((q) => !q.active);
        if (!p) {
          const mesh = new THREE.Mesh(particleGeo, particleMat.clone());
          scene.add(mesh);
          p = { mesh, active: false, vel: new THREE.Vector3(), life: 0, max: 1 };
          particles.push(p);
        }
        p.active = true;
        p.mesh.visible = true;
        p.mesh.position.copy(pos);
        p.mesh.material.color.setHex(color);
        p.mesh.material.emissive.setHex(color);
        p.mesh.scale.setScalar(size * rand(0.6, 1.4));
        p.vel.set(rand(-1, 1), rand(0.2, 1.2), rand(-1, 1)).normalize().multiplyScalar(rand(0.35, 1) * power);
        p.life = rand(0.28, 0.6); p.max = p.life;
      }
    },
    shock(pos, color = 0x66ffe6, maxR = 5, dur = 0.45) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      m.rotation.x = -Math.PI / 2;
      m.position.copy(pos); m.position.y = 0.12;
      scene.add(m);
      rings.push({ mesh: m, t: 0, dur, maxR });
    },
    spawnPortal(pos, color = 0x8b7bff) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      m.rotation.x = -Math.PI / 2;
      m.position.copy(pos); m.position.y = 0.1;
      m.scale.setScalar(2);
      scene.add(m);
      rings.push({ mesh: m, t: 0, dur: 0.6, maxR: 1.6 });
    },
  };
})();

/* ------------------------------------------------------------------- models */
function makeEnemyTemplate(kind) {
  const base = templates.crawler;
  const holder = new THREE.Group();
  if (base) {
    const clone = base.userData.raw.clone(true);
    clone.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          m.envMapIntensity = 0.5;
          if (kind === 'brute') { m.color.multiplyScalar(0.72); m.emissive = new THREE.Color(0xff3355); m.emissiveIntensity = 0.55; }
          else { m.emissive = new THREE.Color(0x6a2bff); m.emissiveIntensity = 0.28; }
        }
      }
    });
    holder.add(clone);
  } else {
    const fb = fallbackModel('crawler');
    if (kind === 'brute') fb.scale.setScalar(1.0);
    holder.add(fb);
    holder.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.material = o.material.clone();
        if (kind === 'brute') { o.material.color.multiplyScalar(0.7); o.material.emissive.setHex(0xff3355); o.material.emissiveIntensity = 0.7; }
      }
    });
  }
  if (kind === 'brute') holder.scale.setScalar(1.75);
  return holder;
}

/* -------------------------------------------------------------------- input */
const keys = new Set();
const stick = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  if (k === 'p' || k === 'escape') { togglePause(); }
  if (k === ' ' && game.mode === 'playing') tryDash();
  if (k === 'm') toggleSound();
  if (k === 'enter' && game.mode === 'menu') startGame();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => { keys.clear(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { keys.clear(); if (game.mode === 'playing') togglePause(); }
});

function onPointerDown(e) {
  if (game.mode !== 'playing') return;
  stick.active = true; stick.id = e.pointerId;
  stick.ox = e.clientX; stick.oy = e.clientY; stick.dx = 0; stick.dy = 0;
  const base = $('stickbase'), nub = $('sticknub');
  base.style.left = (e.clientX - 59) + 'px'; base.style.top = (e.clientY - 59) + 'px';
  nub.style.left = (e.clientX - 26) + 'px'; nub.style.top = (e.clientY - 26) + 'px';
  base.classList.add('on'); nub.classList.add('on');
  base.style.position = 'fixed'; nub.style.position = 'fixed';
}
function onPointerMove(e) {
  if (!stick.active || e.pointerId !== stick.id) return;
  const max = 52;
  let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy;
  const d = Math.hypot(dx, dy);
  if (d > max) { dx = dx / d * max; dy = dy / d * max; }
  stick.dx = dx / max; stick.dy = dy / max;
  const nub = $('sticknub');
  nub.style.left = (stick.ox + dx - 26) + 'px'; nub.style.top = (stick.oy + dy - 26) + 'px';
}
function onPointerUp(e) {
  if (e.pointerId !== stick.id) return;
  stick.active = false; stick.id = null; stick.dx = 0; stick.dy = 0;
  $('stickbase').classList.remove('on'); $('sticknub').classList.remove('on');
}

if (IS_TOUCH) {
  $('touch').classList.add('on');
  $('stickzone').addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  $('dashbtn').addEventListener('pointerdown', (e) => { e.preventDefault(); tryDash(); });
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

function inputVector() {
  let x = 0, z = 0;
  if (keys.has('a') || keys.has('arrowleft')) x -= 1;
  if (keys.has('d') || keys.has('arrowright')) x += 1;
  if (keys.has('w') || keys.has('arrowup')) z -= 1;
  if (keys.has('s') || keys.has('arrowdown')) z += 1;
  if (stick.active) { x += stick.dx; z += stick.dy; }
  const len = Math.hypot(x, z);
  if (len > 1) { x /= len; z /= len; }
  return { x, z, len: Math.min(len, 1) };
}

/* --------------------------------------------------------------------- HUD */
const hud = {
  root: $('hud'), coreBar: $('corebar').firstElementChild, coreNum: $('corenum'),
  hpBar: $('hpbar').firstElementChild, hpNum: $('hpnum'),
  odBar: $('odbar').firstElementChild, odNum: $('odnum'), odWrap: $('odwrap'),
  wave: $('wave'), score: $('score'), combo: $('combo'), comboV: $('combov'),
  banner: $('banner'), bannerBig: $('bannerbig'), bannerSub: $('bannersub'),
  scoreShown: -1, hpShown: -1, coreShown: -1, odShown: -1, waveShown: -1,
};
let bannerTimer = 0;

function banner(big, sub, dur = 1.9) {
  hud.bannerBig.textContent = big;
  hud.bannerSub.textContent = sub || '';
  hud.banner.classList.add('on');
  bannerTimer = dur;
}

/* damage / overdrive vignette (created in JS so it layers above canvas) */
const vignette = document.createElement('div');
vignette.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity .18s;' +
  'background:radial-gradient(ellipse at 50% 55%, rgba(255,30,70,0) 42%, rgba(255,30,70,.55) 100%);z-index:5;';
document.body.appendChild(vignette);
const odVeil = document.createElement('div');
odVeil.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity .35s;' +
  'background:radial-gradient(ellipse at 50% 60%, rgba(255,209,102,0) 55%, rgba(255,209,102,.16) 100%);z-index:4;';
document.body.appendChild(odVeil);

function syncHud() {
  const corePct = clamp(core.hp / core.maxHp * 100, 0, 100);
  if (Math.round(corePct) !== hud.coreShown) {
    hud.coreShown = Math.round(corePct);
    hud.coreBar.style.width = corePct + '%';
    hud.coreNum.textContent = Math.round(corePct) + '%';
    hud.coreBar.style.background = corePct > 55 ? 'linear-gradient(90deg,#3fe0c0,#7ef9e0)'
      : corePct > 25 ? 'linear-gradient(90deg,#ffd166,#ffe9a8)' : 'linear-gradient(90deg,#ff4d6d,#ff8fa3)';
  }
  const hpPct = clamp(player.hp / player.maxHp * 100, 0, 100);
  if (Math.round(hpPct) !== hud.hpShown) {
    hud.hpShown = Math.round(hpPct);
    hud.hpBar.style.width = hpPct + '%';
    hud.hpNum.textContent = Math.round(hpPct) + '%';
  }
  if (game.odActive > 0) {
    const p = game.odActive / CFG.odTime * 100;
    hud.odBar.style.width = p + '%';
    hud.odNum.textContent = 'OVERDRIVE';
    hud.odWrap.classList.add('active'); hud.odWrap.classList.remove('ready');
  } else {
    const p = game.od / CFG.odNeed * 100;
    if (Math.round(p) !== hud.odShown) {
      hud.odShown = Math.round(p);
      hud.odBar.style.width = p + '%';
      hud.odNum.textContent = game.od + '/' + CFG.odNeed;
    }
    hud.odWrap.classList.remove('active');
    hud.odWrap.classList.toggle('ready', game.od >= CFG.odNeed - 2);
  }
  if (game.wave !== hud.waveShown) { hud.waveShown = game.wave; hud.wave.textContent = game.wave; }
  if (game.score !== hud.scoreShown) { hud.scoreShown = game.score; hud.score.textContent = game.score.toLocaleString(); }
  const comboTxt = Math.max(1, Math.round(game.combo));
  hud.combo.classList.toggle('on', comboTxt > 1);
  if (comboTxt > 1) hud.comboV.textContent = 'x' + comboTxt;
  // vignettes
  const hurtPct = clamp(player.hurt, 0, 1);
  const coreLow = core.hp / core.maxHp < 0.3 ? (0.35 + Math.sin(game.time * 6) * 0.12) : 0;
  vignette.style.opacity = String(Math.max(hurtPct, coreLow * 0.7));
  odVeil.style.opacity = game.odActive > 0 ? '1' : '0';
}

/* --------------------------------------------------------------- gameplay  */
function resetGame() {
  for (const e of enemies) scene.remove(e.group);
  enemies.length = 0;
  for (const b of bullets) scene.remove(b.mesh);
  bullets.length = 0;
  for (const p of pickups) scene.remove(p.group);
  pickups.length = 0;
  for (const p of particles) { p.active = false; p.mesh.visible = false; }
  for (const r of rings) { scene.remove(r.mesh); }
  rings.length = 0;

  player.pos.set(0, 0, 12);
  player.vel.set(0, 0, 0);
  player.hp = CFG.playerHp;
  player.facing = Math.PI;
  player.fireTimer = 0; player.dashCd = 0; player.dashTime = 0; player.invuln = 0; player.hurt = 0;
  player.group.position.copy(player.pos);
  player.group.visible = true;

  core.hp = CFG.coreHp; core.hurt = 0; core.touched = 0;
  coreGroup.scale.setScalar(1);

  game.score = 0; game.kills = 0; game.wave = 0; game.combo = 1; game.comboTimer = 0;
  game.od = 0; game.odActive = 0; game.time = 0; game.shake = 0;
  hud.scoreShown = -1; hud.hpShown = -1; hud.coreShown = -1; hud.odShown = -1; hud.waveShown = -1;

  waveState = {
    intermission: 1.2, remaining: 0, spawnTimer: 0, count: 0, spawning: false, index: 0,
  };
}

let waveState = { intermission: 1.2, remaining: 0, spawnTimer: 0, count: 0, spawning: false, index: 0 };

function startGame() {
  Audio2.unlock();
  resetGame();
  setScreen(null);
  hud.root.classList.add('on');
  game.mode = 'playing';
  banner('WAVE 1', 'DEFEND THE CORE', 2.2);
  Audio2.wave();
  waveState.intermission = 1.4;
}

function togglePause() {
  if (game.mode === 'playing') { game.mode = 'paused'; showScreen('pausescreen'); }
  else if (game.mode === 'paused') { game.mode = 'playing'; setScreen(null); }
}

function toggleSound() {
  const muted = Audio2.toggle();
  $('soundbtn').textContent = muted ? '✕' : '♪';
  $('soundbtn').style.opacity = muted ? '0.5' : '1';
}

function gameOver(reason) {
  game.mode = 'over';
  Audio2.over();
  if (game.score > game.best) { game.best = game.score; localStorage.setItem('corekeeper.best', String(game.score)); }
  $('overtitle').textContent = reason === 'core' ? 'CORE LOST' : 'SUIT FAILURE';
  $('overwhy').textContent = reason === 'core' ? 'The station went dark' : 'The keeper has fallen';
  $('finalscore').textContent = game.score.toLocaleString();
  $('finalwave').textContent = game.wave;
  $('finalkills').textContent = game.kills;
  $('bestscore').textContent = game.best.toLocaleString();
  hud.root.classList.remove('on');
  showScreen('over');
  FX.shock(coreGroup.position, 0xff4d6d, 34, 1.6);
}

function playerHurt(dmg) {
  if (player.invuln > 0 || game.mode !== 'playing') return;
  player.hp -= dmg;
  player.hurt = 1;
  player.invuln = 0.35;
  game.shake = Math.max(game.shake, 0.5);
  Audio2.hurt();
  if (player.hp <= 0) { player.hp = 0; gameOver('hp'); }
}

function tryDash() {
  if (game.mode !== 'playing' || player.dashCd > 0) return;
  const v = inputVector();
  if (v.len > 0.1) player.dashDir.set(v.x, 0, v.z).normalize();
  else player.dashDir.set(Math.sin(player.facing), 0, Math.cos(player.facing));
  player.dashTime = CFG.dashTime;
  player.dashCd = CFG.dashCd;
  player.invuln = Math.max(player.invuln, CFG.dashTime + 0.12);
  Audio2.dash();
  FX.shock(player.pos, 0x8b7bff, 4.5, 0.35);
  game.shake = Math.max(game.shake, 0.35);
}

function nearestEnemy(maxDist) {
  let best = null, bd = maxDist * maxDist;
  for (const e of enemies) {
    if (!e.alive || e.spawnT < 0.3) continue;
    const d = e.pos.distanceToSquared(player.pos);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

/* ------------------------------------------------------------------- update */
function updatePlayer(dt) {
  const v = inputVector();
  player.dashCd = Math.max(0, player.dashCd - dt);
  player.invuln = Math.max(0, player.invuln - dt);

  if (player.dashTime > 0) {
    player.dashTime -= dt;
    player.vel.copy(player.dashDir).multiplyScalar(CFG.dashSpeed);
  } else {
    const target = new THREE.Vector3(v.x, 0, v.z).multiplyScalar(CFG.playerSpeed * (v.len > 0 ? 1 : 0));
    player.vel.x = damp(player.vel.x, target.x, 16, dt);
    player.vel.z = damp(player.vel.z, target.z, 16, dt);
  }

  player.pos.x += player.vel.x * dt;
  player.pos.z += player.vel.z * dt;

  const r = Math.hypot(player.pos.x, player.pos.z);
  const lim = CFG.arena - 0.6;
  if (r > lim) { player.pos.x = player.pos.x / r * lim; player.pos.z = player.pos.z / r * lim; }
  // keep off the pedestal
  const dr = Math.hypot(player.pos.x, player.pos.z);
  if (dr < 7.0) {
    const k = 7.0 / Math.max(dr, 0.001);
    player.pos.x *= k; player.pos.z *= k;
  }

  // facing
  const target = nearestEnemy(CFG.autoRange);
  let wantFacing = player.facing;
  if (player.vel.lengthSq() > 1.2) wantFacing = Math.atan2(player.vel.x, player.vel.z);
  else if (target) wantFacing = Math.atan2(target.pos.x - player.pos.x, target.pos.z - player.pos.z);
  let diff = ((wantFacing - player.facing + Math.PI * 3) % TAU) - Math.PI;
  player.facing += diff * Math.min(1, dt * 12);

  player.group.position.copy(player.pos);
  player.group.rotation.y = player.facing;
  playerRing.position.set(player.pos.x, 0.035, player.pos.z);
  playerRing.material.opacity = 0.30 + (player.dashCd > 0 ? 0.15 : 0.25) * (0.6 + 0.4 * Math.sin(game.time * 4));
  playerRing.scale.setScalar(1 + Math.sin(game.time * 3) * 0.04);

  // model animation
  if (player.model) {
    const moving = player.vel.lengthSq() > 2;
    player.walkPhase += dt * (moving ? 13 : 4);
    const bob = moving ? Math.abs(Math.sin(player.walkPhase)) * 0.10 : Math.sin(player.walkPhase * 0.6) * 0.04;
    player.model.position.y = bob;
    player.model.rotation.z = clamp(-player.vel.x * 0.008, -0.14, 0.14);
    player.model.rotation.x = clamp(player.vel.z * 0.010, -0.16, 0.16);
  }

  // firing
  player.fireTimer -= dt;
  const rate = game.odActive > 0 ? CFG.fireCd * 0.48 : CFG.fireCd;
  if (player.fireTimer <= 0) {
    if (target) {
      player.fireTimer = rate;
      fireAt(target);
    } else {
      player.fireTimer = Math.min(player.fireTimer, 0);
    }
  }
}

function fireAt(target) {
  const origin = player.pos.clone(); origin.y = 1.35;
  const aim = target.pos.clone(); aim.y = Math.min(1.0, target.radius * 0.8);
  const dir = aim.sub(origin).normalize();
  // slight prediction
  dir.x += target.vel.x * 0.012; dir.z += target.vel.z * 0.012;
  dir.normalize();

  if (game.odActive > 0) {
    const spread = 0.10;
    for (const a of [-spread, 0, spread]) {
      const d = dir.clone();
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = d.x * ca - d.z * sa, nz = d.x * sa + d.z * ca;
      d.x = nx; d.z = nz;
      FX.spawnBullet(origin, d, CFG.bulletDmg);
    }
  } else {
    FX.spawnBullet(origin, dir, CFG.bulletDmg);
  }
  Audio2.shoot();
  FX.sparks(origin, 0xaafff0, 2, 3, 0.7);
}

function spawnEnemy() {
  const n = game.wave;
  const bruteChance = n >= 3 ? Math.min(0.34, 0.05 * n) : 0;
  const isBrute = Math.random() < bruteChance;
  const group = makeEnemyTemplate(isBrute ? 'brute' : 'crawler');
  const a = rand(0, TAU), r = rand(CFG.arena - 3.2, CFG.arena - 0.6);
  const pos = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
  group.position.copy(pos);
  group.rotation.y = a + Math.PI;
  scene.add(group);

  const hp = isBrute ? (70 + n * 16) : (26 + n * 7);
  enemies.push({
    group, pos,
    vel: new THREE.Vector3(),
    hp, maxHp: hp,
    speed: isBrute ? Math.min(7.2, 3.0 + n * 0.24) : Math.min(10.0, 4.1 + n * 0.32),
    radius: isBrute ? 1.5 : 0.85,
    dmg: isBrute ? 16 : 7,
    coreDps: isBrute ? 13 : 6.5,
    type: isBrute ? 'brute' : 'crawler',
    attackCd: 0,
    alive: true,
    spawnT: 0,
    phase: rand(0, TAU),
    hitFlash: 0,
  });
  FX.spawnPortal(pos, isBrute ? 0xff5577 : 0x8b7bff);
}

function killEnemy(e, idx) {
  e.alive = false;
  scene.remove(e.group);
  enemies.splice(idx, 1);
  game.kills++;
  game.comboTimer = 2.6;
  game.combo = Math.min(9, game.combo + 1);
  const gained = Math.round(10 * game.combo * (e.type === 'brute' ? 2.2 : 1));
  game.score += gained;
  FX.sparks(e.pos.clone().setY(1), e.type === 'brute' ? 0xff7799 : 0x8b7bff, e.type === 'brute' ? 18 : 11, 9, e.type === 'brute' ? 1.5 : 1);
  FX.shock(e.pos, e.type === 'brute' ? 0xff7799 : 0x8b7bff, e.type === 'brute' ? 5 : 3, 0.4);
  Audio2.kill();
  game.shake = Math.max(game.shake, e.type === 'brute' ? 0.4 : 0.18);

  // drops
  const dropRoll = Math.random();
  if (dropRoll < 0.42) spawnPickup(e.pos, 'energy');
  else if (dropRoll < 0.50) spawnPickup(e.pos, 'repair');
}

function spawnPickup(pos, kind) {
  const group = new THREE.Group();
  if (kind === 'energy' && templates.crystal) {
    const c = templates.crystal.userData.raw.clone(true);
    c.traverse((o) => { if (o.isMesh) { o.castShadow = false; } });
    group.add(c);
  } else {
    const fb = fallbackModel(kind === 'energy' ? 'crystal' : 'crystal');
    fb.traverse((o) => {
      if (o.isMesh) {
        o.material = o.material.clone();
        if (kind === 'repair') { o.material.color.setHex(0xff6b8a); o.material.emissive.setHex(0xff3355); }
      }
    });
    group.add(fb);
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: GLOW_TEX, color: kind === 'energy' ? 0x9d8bff : 0xff5d7a, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.75,
  }));
  glow.scale.set(2.2, 2.2, 1); glow.position.y = 0.45;
  group.add(glow);
  group.position.copy(pos); group.position.y = 0.2;
  scene.add(group);
  pickups.push({ group, pos: group.position, kind, life: 16, phase: rand(0, TAU), taken: false });
}

function updateEnemies(dt) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    e.spawnT += dt;
    if (e.spawnT < 0.35) {
      e.group.scale.setScalar(clamp(e.spawnT / 0.35, 0.05, 1) * (e.type === 'brute' ? 1.75 : 1));
    } else if (e.type === 'brute' && e.group.scale.x < 1.74) {
      e.group.scale.setScalar(1.75);
    }

    const toCore = Math.hypot(e.pos.x, e.pos.z);
    const distToPlayer = Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z);
    let tx = -e.pos.x, tz = -e.pos.z;         // toward core
    let attackingCore = false;

    if (distToPlayer < 9.5 && distToPlayer < toCore) {
      tx = player.pos.x - e.pos.x; tz = player.pos.z - e.pos.z;
    }

    const len = Math.hypot(tx, tz) || 1;
    const ux = tx / len, uz = tz / len;

    // separation
    let sx = 0, sz = 0;
    for (const o of enemies) {
      if (o === e) continue;
      const dx = e.pos.x - o.pos.x, dz = e.pos.z - o.pos.z;
      const d2 = dx * dx + dz * dz;
      const minD = (e.radius + o.radius) * 1.06;
      if (d2 < minD * minD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        sx += dx / d * (1 - d / minD);
        sz += dz / d * (1 - d / minD);
      }
    }

    const stopCore = toCore <= 6.0 + e.radius * 0.15;
    const stopPlayer = distToPlayer <= player.radius + e.radius + 0.15;

    if (stopCore && !stopPlayer) {
      attackingCore = true;
    }

    if (!attackingCore && !stopPlayer) {
      e.vel.x = damp(e.vel.x, (ux * e.speed) + sx * 9, 8, dt);
      e.vel.z = damp(e.vel.z, (uz * e.speed) + sz * 9, 8, dt);
    } else {
      e.vel.x = damp(e.vel.x, sx * 5, 8, dt);
      e.vel.z = damp(e.vel.z, sz * 5, 8, dt);
    }

    e.pos.x += e.vel.x * dt;
    e.pos.z += e.vel.z * dt;

    // clamp to arena
    const rr = Math.hypot(e.pos.x, e.pos.z);
    if (rr > CFG.arena + 4) { e.pos.x = e.pos.x / rr * (CFG.arena + 4); e.pos.z = e.pos.z / rr * (CFG.arena + 4); }

    e.group.position.set(e.pos.x, 0, e.pos.z);
    const moveAngle = Math.atan2(e.vel.x, e.vel.z);
    if (Math.hypot(e.vel.x, e.vel.z) > 0.4) {
      let df = ((moveAngle - e.group.rotation.y + Math.PI * 3) % TAU) - Math.PI;
      e.group.rotation.y += df * Math.min(1, dt * 9);
    }
    e.phase += dt * (e.type === 'brute' ? 5 : 9);
    e.group.position.y = Math.abs(Math.sin(e.phase)) * (e.type === 'brute' ? 0.06 : 0.09);

    // attacks
    e.attackCd = Math.max(0, e.attackCd - dt);
    if (attackingCore) {
      core.hp -= e.coreDps * dt;
      core.touched = 0.35;
      core.hurt = Math.min(1, core.hurt + dt * 2);
      if (Math.random() < dt * 6) FX.sparks(new THREE.Vector3(rand(-2, 2), rand(1, 4), rand(-2, 2)), 0xff5577, 3, 4, 0.8);
      if (Math.random() < dt * 1.8) Audio2.coreHit();
      game.shake = Math.max(game.shake, 0.12);
      if (core.hp <= 0) { core.hp = 0; gameOver('core'); }
    } else if (stopPlayer && e.attackCd <= 0) {
      e.attackCd = 0.85;
      playerHurt(e.dmg);
      FX.sparks(player.pos.clone().setY(1.1), 0xff5577, 6, 6, 1);
    }

    // hit flash
    if (e.hitFlash > 0) {
      e.hitFlash = Math.max(0, e.hitFlash - dt * 3);
    }

    // death
    if (e.hp <= 0) killEnemy(e, i);
  }
}

function updateBullets(dt) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.life -= dt;
    b.pos.addScaledVector(b.vel, dt);
    b.mesh.position.copy(b.pos);
    let dead = b.life <= 0;

    if (!dead) {
      for (let j = enemies.length - 1; j >= 0; j--) {
        const e = enemies[j];
        if (!e.alive) continue;
        const dx = b.pos.x - e.pos.x, dz = b.pos.z - e.pos.z, dy = b.pos.y - 0.9;
        const rr = (e.radius + b.radius);
        if (dx * dx + dz * dz < rr * rr && Math.abs(dy) < e.radius + 1.2) {
          e.hp -= b.dmg;
          e.hitFlash = 1;
          FX.sparks(b.pos.clone(), 0xaafff0, 4, 5, 0.8);
          Audio2.hit();
          dead = true;
          break;
        }
      }
    }

    if (dead) {
      scene.remove(b.mesh);
      bullets.splice(i, 1);
    }
  }
}

function updatePickups(dt) {
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.life -= dt;
    p.phase += dt * 2.2;
    p.group.rotation.y += dt * 1.7;
    p.group.position.y = 0.55 + Math.sin(p.phase) * 0.18;
    const d = Math.hypot(p.group.position.x - player.pos.x, p.group.position.z - player.pos.z);
    if (d < 1.9 || p.life <= 0) {
      if (d < 1.9) {
        if (p.kind === 'energy') {
          game.od = Math.min(CFG.odNeed, game.od + 1);
          if (game.od >= CFG.odNeed && game.odActive <= 0) {
            game.odActive = CFG.odTime;
            game.od = 0;
            Audio2.od();
            banner('OVERDRIVE', 'TRIPLE SHOT · RAPID FIRE', 1.6);
            FX.shock(player.pos, 0xffd166, 9, 0.7);
          }
        } else {
          player.hp = Math.min(player.maxHp, player.hp + 18);
        }
        FX.sparks(p.group.position.clone(), p.kind === 'energy' ? 0xbba8ff : 0xff8fa3, 8, 5, 0.9);
        Audio2.pickup();
      }
      scene.remove(p.group);
      pickups.splice(i, 1);
    }
  }
}

function updateFx(dt) {
  for (const p of particles) {
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) { p.active = false; p.mesh.visible = false; continue; }
    p.vel.y -= dt * 9;
    p.mesh.position.addScaledVector(p.vel, dt);
    const k = p.life / p.max;
    p.mesh.scale.setScalar(Math.max(0.02, k) * 1.2);
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    r.t += dt;
    const k = r.t / r.dur;
    if (k >= 1) { scene.remove(r.mesh); r.mesh.material.dispose(); rings.splice(i, 1); continue; }
    const s = lerp(0.6, r.maxR, k);
    r.mesh.scale.setScalar(s);
    r.mesh.material.opacity = (1 - k) * 0.85;
  }
}

function updateWaves(dt) {
  if (!waveState.spawning) {
    waveState.intermission -= dt;
    if (waveState.intermission <= 0) {
      game.wave++;
      const n = game.wave;
      waveState.count = Math.round(4 + n * 1.9);
      waveState.remaining = waveState.count;
      waveState.spawnTimer = 0;
      waveState.interval = Math.max(0.30, 0.95 - n * 0.045);
      waveState.spawning = true;
      banner('WAVE ' + n, n % 5 === 0 ? 'HEAVY ASSAULT' : 'INCOMING', 1.9);
      Audio2.wave();
    }
    return;
  }

  if (waveState.remaining > 0) {
    waveState.spawnTimer -= dt;
    if (waveState.spawnTimer <= 0) {
      spawnEnemy();
      waveState.remaining--;
      waveState.spawnTimer = waveState.interval * rand(0.72, 1.28);
    }
  } else if (enemies.length === 0) {
    waveState.spawning = false;
    waveState.intermission = CFG.waveBreak;
    const bonus = 80 * game.wave;
    game.score += bonus;
    banner('WAVE CLEAR', '+' + bonus + ' · NEXT IN ' + Math.ceil(CFG.waveBreak) + 's', 2.0);
    // partial core repair reward
    core.hp = Math.min(core.maxHp, core.hp + 6);
    Audio2.pickup();
  }
}

function updateCore(dt) {
  core.touched = Math.max(0, core.touched - dt);
  core.hurt = Math.max(0, core.hurt - dt * 1.5);
  const hpPct = core.hp / core.maxHp;
  if (core.touched <= 0 && hpPct < 1) core.hp = Math.min(core.maxHp, core.hp + CFG.coreRegen * dt);

  const pulse = 1 + Math.sin(game.time * 2.4) * 0.03;
  coreGroup.rotation.y += dt * 0.35;
  coreGroup.position.y = Math.sin(game.time * 1.4) * 0.09;
  coreGroup.scale.setScalar(pulse * (1 - core.hurt * 0.06));

  const danger = 1 - hpPct;
  coreLight.color.setHSL(lerp(0.46, 0.98, Math.min(1, danger * 1.3)), 0.85, 0.62);
  coreLight.intensity = 2.6 + Math.sin(game.time * 5) * 0.35 + core.hurt * 4;
  coreHalo.material.color.copy(coreLight.color);
  coreHalo.material.opacity = 0.55 + core.hurt * 0.35;
  rimMat.emissive.setHSL(lerp(0.46, 0.98, Math.min(1, danger * 1.3)), 0.8, 0.55);
  coreGlow.material.opacity = 0.18 + 0.12 * (1 - danger) + core.hurt * 0.2;

  if (core.hp <= 0 && game.mode === 'playing') gameOver('core');
}

function updateCamera(dt) {
  const look = new THREE.Vector3().copy(coreGroup.position).lerp(player.pos, 0.52);
  look.y = 1.4;

  const aspect = camera.aspect;
  const fovV = camera.fov * Math.PI / 180;
  const fovH = 2 * Math.atan(Math.tan(fovV / 2) * aspect);
  const R = aspect < 1 ? 15.5 : 20.0;
  let dist = Math.max(R / Math.tan(fovV / 2), R / Math.tan(fovH / 2)) * 0.96;
  dist = clamp(dist, 32, 125) * (CFG.camZoom || 1);

  const dir = aspect < 1
    ? new THREE.Vector3(0, 1.02, 0.45).normalize()
    : new THREE.Vector3(0, 0.86, 0.60).normalize();
  const desired = look.clone().addScaledVector(dir, dist);
  camera.position.lerp(desired, 1 - Math.exp(-3.2 * dt));

  if (game.shake > 0.001) {
    const s = game.shake;
    camera.position.x += rand(-1, 1) * s * 0.75;
    camera.position.y += rand(-1, 1) * s * 0.55;
    camera.position.z += rand(-1, 1) * s * 0.75;
    game.shake = Math.max(0, game.shake - dt * 1.9);
  }
  camera.lookAt(look);
}

/* ------------------------------------------------------------------- frames */
const clock = new THREE.Clock();
let tGlobal = 0;
let fpsAcc = 0, fpsCount = 0, quality = 1;

/* drop resolution / bloom when the device struggles */
function adaptQuality(dt) {
  fpsAcc += dt; fpsCount++;
  if (fpsAcc < 2.5) return;
  const fps = fpsCount / fpsAcc;
  if (fps < 36 && quality > 0.55) {
    quality = Math.max(0.55, quality - 0.15);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8) * quality);
    composer.setPixelRatio(renderer.getPixelRatio());
    if (quality <= 0.7 && bloomPass) bloomPass.enabled = false;
    onResize();
  }
  fpsAcc = 0; fpsCount = 0;
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  tGlobal += dt;

  // ambient motion always
  for (const d of debris) {
    d.rotation.x += d.userData.spin.x * dt;
    d.rotation.y += d.userData.spin.y * dt;
    d.rotation.z += d.userData.spin.z * dt;
  }
  // drifting dust
  {
    const arr = dust.points.geometry.attributes.position.array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] += dt * 0.28;
      if (arr[i + 1] > 9.5) arr[i + 1] = 0.2;
    }
    dust.points.geometry.attributes.position.needsUpdate = true;
  }

  if (game.mode === 'playing') {
    game.time += dt;
    adaptQuality(dt);
    game.comboTimer = Math.max(0, game.comboTimer - dt);
    if (game.comboTimer <= 0 && game.combo > 1) game.combo = Math.max(1, game.combo - dt * 3.2);
    if (game.odActive > 0) game.odActive = Math.max(0, game.odActive - dt);
    player.hurt = Math.max(0, player.hurt - dt * 2.2);

    updatePlayer(dt);
    updateEnemies(dt);
    updateBullets(dt);
    updatePickups(dt);
    updateWaves(dt);
    updateCore(dt);
    updateFx(dt);
    syncHud();
    if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) hud.banner.classList.remove('on'); }
  } else if (game.mode === 'menu' || game.mode === 'over') {
    game.time += dt * 0.5;
    updateCore(dt);
    updateFx(dt);
    coreGroup.rotation.y += dt * 0.15;
  }

  updateCamera(dt);
  composer.render();
}

/* ------------------------------------------------------------------- resize */
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 250));

/* ------------------------------------------------------------------- screens */
const screens = { start: $('start'), over: $('over'), pausescreen: $('pausescreen') };
function showScreen(name) {
  for (const k in screens) screens[k].classList.toggle('on', k === name);
}
function setScreen(name) {
  for (const k in screens) screens[k].classList.toggle('on', k === name);
}

$('playbtn').addEventListener('click', startGame);
$('againbtn').addEventListener('click', startGame);
$('menubtn').addEventListener('click', () => { game.mode = 'menu'; showScreen('start'); });
$('resumebtn').addEventListener('click', togglePause);
$('quitbtn').addEventListener('click', () => { game.mode = 'menu'; showScreen('start'); hud.root.classList.remove('on'); });
$('pausebtn').addEventListener('click', togglePause);
$('soundbtn').addEventListener('click', toggleSound);

/* ------------------------------------------------------------------- boot  */
function setLoad(pct, txt) {
  $('loadbar').firstElementChild.style.width = pct + '%';
  if (txt) $('loadtxt').textContent = txt;
}

async function boot() {
  onResize();
  frame();

  setLoad(6, 'Calibrating optics…');
  let done = 0;
  const results = await Promise.allSettled(MODELS.map(async (spec) => {
    try {
      const h = await loadModel(spec);
      return { key: spec.key, holder: h };
    } finally {
      done++;
      setLoad(10 + (done / MODELS.length) * 78, 'Loading models… ' + done + '/' + MODELS.length);
    }
  }));

  for (const r of results) {
    if (r.status === 'fulfilled') {
      const { key, holder } = r.value;
      templates[key] = holder;
    }
  }

  // core: the AI gyroscope as a cradle, with a live energy orb inside it
  {
    const h = templates.core || fallbackModel('core');
    h.position.y = 1.35;
    h.rotation.y = 0.4;
    h.rotation.x = -0.18;
    coreGroup.add(h);

    const orbMat = new THREE.MeshStandardMaterial({
      color: 0x8dffe8, emissive: 0x37e8c8, emissiveIntensity: 1.5, roughness: 0.18, metalness: 0.1,
    });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(1.45, 32, 24), orbMat);
    orb.position.y = 8.1;
    coreGroup.add(orb);
    const orbGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: GLOW_TEX, color: 0x8dffe8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9,
    }));
    orbGlow.scale.set(11, 11, 1);
    orbGlow.position.y = 8.1;
    coreGroup.add(orbGlow);
    window.__coreOrb = orb;
  }
  // player
  {
    const h = templates.mech || fallbackModel('mech');
    h.castShadow = true;
    player.model = h;
    playerGroup.add(h);
  }
  // arena props
  {
    const base = templates.pillar || fallbackModel('pillar');
    const spots = 7;
    for (let i = 0; i < spots; i++) {
      const a = (i / spots) * TAU + rand(-0.16, 0.16);
      const r = rand(14.5, 18.0);
      const p = base.clone(true);
      p.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      p.rotation.y = rand(0, TAU);
      const s = rand(0.55, 0.95);
      p.scale.setScalar(s);
      p.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      world.add(p);
    }
  }

  setLoad(100, 'Ready');
  await new Promise((r) => setTimeout(r, 380));
  $('load').classList.add('done');
  game.mode = 'menu';
  showScreen('start');
}

/* expose for debugging / verification */
window.__corekeeper = { game, player, core, enemies, scene, camera, renderer, CFG, templates };

boot().catch((err) => {
  console.error(err);
  setLoad(100, 'Failed to boot — ' + err.message);
});
