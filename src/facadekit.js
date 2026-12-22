// Real relief on the walls and roofs nobody photographed, built only near the eye: shutters folded back, sills, cornices, iron balconies, downpipes,
// air conditioners, chimneys with their pots, aerials. Places come from layout() and hw() in layout.js, which the wall shader follows too. The pieces are put together by dress.js in a worker.
import * as THREE from 'three';
import { covered } from './facade.js';
import { work, sheetGeometry, streams, kitMaterials } from './photo.js';

const CELL = 64, NEAR = 150, FAR = 230;
export function makeRelief({ scene, shadows, world } = {}) {
  const cells = new Map(), index = new Map(), done = new Set(), mat = kitMaterials(), inbox = []; let tick = 0;
  function file(t) {                                                       // a tile's walls into cells
    const { F, bs } = t, key = `${t.i}_${t.j}`; if (!F) return;
    for (let i = 0; i < F.length / 9; i++) { const o = i * 9, [x1, z1, x2, z2, g, top, lo, b, fl] = F.subarray(o, o + 9), L = Math.hypot(x2 - x1, z2 - z1), H = top - g; if (fl === 1 || L < 1.7 || H < 2.7 || lo > g + 2.6 || x1 < -420 || x1 > 860 || z1 < -1120 || z1 > -180) continue;
      const k = Math.floor((x1 + x2) / 2 / CELL) + ',' + Math.floor((z1 + z2) / 2 / CELL), st = bs[b * 4]; let l = index.get(k); if (!l) index.set(k, l = []);
      l.push({ x1, z1, L, H, g, u: [(x2 - x1) / L, (z2 - z1) / L], st: st === 2 && Math.abs((x1 + x2) / 2 - 230) < 560 && Math.abs((z1 + z2) / 2 + 640) < 380 ? 0 : st, s1: bs[b * 4 + 1], s2: bs[b * 4 + 2], id: (i * 13.7 + t.i * 5.1 + t.j * 3.3) % 911, key, i }); }
  }
  function make(k) {
    const l = index.get(k); if (!l) return null; const c = []; for (const w of l) w.bare = covered(w.key, w.i); work({ walls: l }).then(r => inbox.push([k, c, r]), e => console.error('relief', e)); return c;
  }
  function place([k, c, { A, I }]) { if (cells.get(k) !== c) return; for (const [p, m] of [[A, mat.solid], [I, mat.iron]]) { if (!p) continue; const q = new THREE.Mesh(sheetGeometry(p), m); q.matrixAutoUpdate = false; scene.add(q); shadows?.add(q); c.push(q); } }
  const drop = c => { for (const q of c || []) { scene.remove(q); shadows?.remove?.(q); q.geometry.dispose(); } };
  return { update(eye) {
    for (const f of streams) f(eye); if (inbox.length) place(inbox.shift()); if (!world || tick++ % 6) return;
    for (const t of world.tiles.values()) if (t.state === 2 && !done.has(t)) { done.add(t); file(t); }
    const ci = Math.floor(eye.x / CELL), cj = Math.floor(eye.z / CELL), R = Math.ceil(NEAR / CELL), far = c => { const [i, j] = c.split(',').map(Number); return Math.hypot(Math.max(0, Math.abs(eye.x - (i + .5) * CELL) - CELL / 2), Math.max(0, Math.abs(eye.z - (j + .5) * CELL) - CELL / 2), Math.max(0, eye.y - 40)); };
    let best = null, bd = NEAR; for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) { const k = i + ',' + j; if (cells.has(k) || !index.has(k)) continue; const d = far(k); if (d < bd) { bd = d; best = k; } }
    if (best) cells.set(best, make(best)); for (const [k, c] of cells) if (far(k) > FAR) { drop(c); cells.delete(k); }
  } };
}
