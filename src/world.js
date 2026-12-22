// Streams the city in 512 m tiles round the player.
import * as THREE from 'three';
import { terrainGeometry, terrainMaterial, setStep, quayMaterial } from './ground.js';
import { buildingGeometry, buildingMaterial } from './facade.js';
import { U } from './shading.js';
import { stream } from './stream.js';
export const S = 512, X0 = -5120, Z1 = 6144;             // west edge, south edge
const BASE = './data/';
export class World extends EventTarget {
  constructor(scene, renderer, shadows, city, tex) {
    super(); this.scene = scene; this.r = renderer; this.sh = shadows; this.tiles = new Map(); this.tex = tex; this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    for (const [i, j, land, photo, kx, kz, lo, hi, nb, nt] of city.tiles) this.tiles.set(i + ',' + j, { i, j, land, photo, lean: new THREE.Vector2(kx, kz), lo, hi, nb, nt, x: X0 + i * S, z: Z1 - (j + 1) * S, state: 0 });
    this.queue = []; this.busy = 0; this.ready = 0; this.W = Array.from({ length: Math.max(2, Math.min(5, (navigator.hardwareConcurrency || 4) - 2)) }, () => { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.onmessage = e => this.done(e.data, w); return w; }); this.idle = [...this.W];
    this.quay = quayMaterial(); this.inbox = []; this.img = new THREE.ImageBitmapLoader(); this.img.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none' }); this.photos = 0; this.overview = new THREE.Vector4(-5120, -5120, 1 / 10240, 1 / 11264);
  }
  tile(x, z) { return this.tiles.get(Math.floor((x - X0) / S) + ',' + (Math.ceil((Z1 - z) / S) - 1)); }
  /** Terrain height; sea level where there is none. */
  ground(x, z) {
    const t = this.tile(x, z); if (!t || !t.H) return .5; let u = Math.min(127.999, Math.max(0, (x - t.x) / 4)), v = Math.min(127.999, Math.max(0, (z - t.z) / 4)); const i = u | 0, j = v | 0, H = t.H, k = j * 129 + i; u -= i; v -= j;
    return u + v < 1 ? H[k] + (H[k + 1] - H[k]) * u + (H[k + 129] - H[k]) * v : H[k + 130] + (H[k + 129] - H[k + 130]) * (1 - u) + (H[k + 1] - H[k + 130]) * (1 - v);
  }
  /** Highest roof over a point, or -99. */
  roof(x, z) { const t = this.tile(x, z); if (!t || !t.T) return -99; return t.T[Math.min(255, Math.max(0, (z - t.z) / 2 | 0)) * 256 + Math.min(255, Math.max(0, (x - t.x) / 2 | 0))]; }
  sea(x, z) { const d = this.seaMap; if (!d) return 0; const i = Math.floor((x + 5120) / 4), j = Math.floor((z + 5120) / 4); if (i < 0 || j < 0 || i >= d.w || j >= d.h) return -60; return (d.a[(j * d.w + i) * 4] - 128) / 2; }
  want(eye) {
    const q = []; for (const t of this.tiles.values()) { t.d = Math.hypot(Math.max(0, Math.abs(eye.x - t.x - 256) - 256), Math.max(0, Math.abs(eye.z - t.z - 256) - 256)); if (!t.state && t.land) q.push({ t, kind: 'tile', p: t.d }); if (t.state === 2 && !t.g && !t.gq && t.d < 620 && eye.y < 900) q.push({ t, kind: 'ground', p: t.d * .8 }); }
    q.sort((a, b) => a.p - b.p); this.queue = q;
  }
  pump() {
    while (this.idle.length && this.queue.length) { const { t, kind } = this.queue.shift(); if (kind === 'tile') { if (t.state) continue; t.state = 1; } else { if (t.gq) continue; t.gq = true; } this.idle.pop().postMessage({ id: t.i + ',' + t.j, kind, url: new URL(BASE + `t/${t.i}_${t.j}.bin`, location.href).href, x0: t.x, z0: t.z }); }
  }
  done(m, w) { this.idle.push(w); this.pump(); const t = this.tiles.get(m.id); if (m.err) { console.warn(m.id, m.err); if (m.kind === 'tile') { t.state = 0; t.land = (t.land || 0) - .34 > 0 ? t.land - .34 : 0; } return; } this.inbox.push(m); }
  build(m) {
    const t = this.tiles.get(m.id);
    if (m.kind === 'ground') { t.g = new THREE.DataTexture(m.g, 513, 513); t.g.magFilter = t.g.minFilter = THREE.LinearFilter; t.g.needsUpdate = true; t.gm = m.g; if (t.u) { t.u.uGround.value = t.g; t.u.uHas.value = 1; } return; }
    Object.assign(t, { H: m.H, T: m.T, F: m.F, bs: m.bs, tp: m.tp, ta: m.ta, state: 2 });
    const u = t.u = { uOrtho: { value: this.tex.city }, uOM: { value: this.overview }, uGround: { value: this.tex.blank }, uHas: { value: 0 }, uT: { value: new THREE.Vector2(t.x, t.z) }, uSea: { value: this.tex.sea }, uLean: { value: t.lean } };
    const put = (mesh, cast) => { mesh.position.set(t.x, 0, t.z); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.updateMatrixWorld(true); this.scene.add(mesh); if (cast) this.sh.add(mesh); return mesh; };
    t.terrain = put(new THREE.Mesh(terrainGeometry(m.H, m.n, 1), terrainMaterial(u)));
    if (m.b) t.build = put(new THREE.Mesh(buildingGeometry(m.b), buildingMaterial(u)), true);
    if (m.q) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.q, 3)); g.setIndex(new THREE.BufferAttribute(m.qi, 1)); t.quay = put(new THREE.Mesh(g, this.quay)); }
    this.ready++; this.dispatchEvent(new CustomEvent('tile', { detail: t }));
  }
  update(eye) {
    if (!this.last || this.last.distanceTo(eye) > 40 || !(this.n = (this.n || 0) + 1 & 63)) { this.last = eye.clone(); this.want(eye); this.pump(); this.detail(eye); }
    const t0 = performance.now(); while (this.inbox.length && performance.now() - t0 < 5) this.build(this.inbox.shift());
  }
  detail(eye) {
    const l = [...this.tiles.values()].filter(t => t.state === 2).sort((a, b) => a.d - b.d), up = Math.max(0, eye.y - 60);
    for (const t of l) { const d = Math.hypot(t.d, up); setStep(t.terrain.geometry, d < 900 ? 1 : d < 2200 ? 2 : d < 4500 ? 4 : 8);
      if (t.photo && !t.pq && d < 1900 && this.photos < 4) { t.pq = true; this.photos++; this.img.load(BASE + `o/${t.i}_${t.j}.webp`, async b => { const x = new THREE.Texture(b); x.colorSpace = THREE.SRGBColorSpace; x.flipY = false; x.generateMipmaps = true; x.minFilter = THREE.LinearMipmapLinearFilter; x.anisotropy = this.aniso; await stream(x); this.photos--; t.p = x; t.u.uOrtho.value = x; t.u.uOM.value = new THREE.Vector4(t.x, t.z, 1 / S, 1 / S); this.last = null; }, undefined, () => { this.photos--; }); }
      if (t.p && d > 2900) { t.p.image.close?.(); t.p.dispose(); t.p = null; t.pq = false; t.u.uOrtho.value = this.tex.city; t.u.uOM.value = this.overview; }
      if (t.g && t.d > 900) { t.g.dispose(); t.g = null; t.gm = null; t.gq = false; t.u.uHas.value = 0; t.u.uGround.value = this.tex.blank; } }
  }
}
