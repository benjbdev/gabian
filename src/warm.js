// Makes shaders, buffers and pipelines ready a little at a time, before the eye first meets the things that need them: met cold, each costs a frame 10 to 120 ms.
import * as THREE from 'three';
export function makeWarm(renderer, scene) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), box = new THREE.Scene(), P = renderer.properties, seen = new WeakSet(), sent = new WeakSet(), R = THREE.RedFormat; box.matrixWorldAutoUpdate = false; cam.layers.enableAll();
  // the same kinds of target as the picture's own and the shadows', a few pixels large
  const depth = t => { t.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); t.depthTexture.compareFunction = renderer.state.buffers.depth.getReversed() ? THREE.GreaterEqualCompare : THREE.LessEqualCompare; return t; };
  const [main, less] = [4, 2].map(samples => { const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples }); t.depthTexture = new THREE.DepthTexture(4, 4, renderer.state.buffers.depth.getReversed() ? THREE.FloatType : THREE.UnsignedIntType); return t; }), sh = [depth(new THREE.WebGLRenderTarget(4, 4, { format: R, type: THREE.FloatType })), depth(new THREE.WebGLRenderTarget(4, 4, { format: R, type: THREE.UnsignedByteType }))];
  less.had = new WeakSet(); let q = [], n = 0, had = 0; const api = { update, get left() { return q.length; } };
  const mask = m => m.userData.kept ?? m.layers.mask, show = m => { if (m.userData.kept !== undefined) { m.layers.mask |= m.userData.kept; delete m.userData.kept; } }, twins = m => [m.material, mask(m) & 2 ? m.material.userData.depth : null];
  const ready = m => twins(m).every(k => !k || P.get(k).currentProgram?.isReady());
  function send(m) { for (const k of twins(m)) if (k && !sent.has(k)) { sent.add(k); const was = m.material; m.material = k; box.children = [m]; renderer.compile(box, cam); m.material = was; } }
  function draw(m) {
    const [mat, dep] = twins(m), g = m.geometry, { visible, frustumCulled } = m, c = g.instanceCount; m.visible = true; m.frustumCulled = false; if (g.isInstancedBufferGeometry && !(c > 0 && c < 2)) g.instanceCount = 1; box.children = [m];
    for (const t of less.had.has(mat) ? [main] : [main, less]) { renderer.setRenderTarget(t); renderer.render(box, cam); } less.had.add(mat);            // two samples a pixel: what post.js falls back to when frames come late
    if (dep) { m.material = dep; for (const t of sh) { renderer.setRenderTarget(t); renderer.render(box, cam); } m.material = mat; }
    m.visible = visible; m.frustumCulled = frustumCulled; if (g.isInstancedBufferGeometry) g.instanceCount = c;
  }
  /** Once a frame, before anything is drawn. */
  function update(ms = 3) {
    if (!(n++ % 12) || scene.children.length !== had) { had = scene.children.length; scene.traverse(o => { if (!o.isMesh || seen.has(o)) return; seen.add(o); if (!o.geometry || !o.material?.isMaterial) return; q.push(o); if (n > 2 && !(o.renderOrder < 0)) { o.userData.kept = o.layers.mask; o.layers.mask = 0; } }); } if (!q.length) return;     // not shown before it is ready
    const t = performance.now(), keep = [], late = () => performance.now() - t > ms; let i = 0;
    for (; i < q.length && !late(); i++) { const m = q[i]; if (!m.parent) { show(m); continue; } if (!twins(m).every(k => !k || sent.has(k))) send(m); if (ready(m)) { show(m); draw(m); } else keep.push(m); }
    q = q.slice(i).concat(keep); box.children = []; renderer.setRenderTarget(null);
  }
  return api;
}
