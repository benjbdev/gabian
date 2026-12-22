// Unpacks one 512 m tile into arrays ready for the graphics card.
import { load } from './format.js';
const N = 129, U = 40;
const cache = new Map();
onmessage = async e => {
  const { id, url, kind, x0, z0 } = e.data;
  try {
    const f = cache.get(url) || await load(url); cache.delete(url);
    if (kind === 'ground') { const g = f.sec.g, n = 513 * 513, o = new Uint8Array(n * 4); for (let c = 0; c < 4; c++) for (let y = 0; y < 513; y++) { let v = 0, p = c * n + y * 513; for (let x = 0; x < 513; x++) { v = (v + g[p + x]) & 255; o[(y * 513 + x) * 4 + c] = v; } }
      postMessage({ id, kind, g: o }, [o.buffer]); return; }
    const out = { id, kind, k: f.k, sea: f.sea }, tr = [];
    // terrain
    const d = f.sec.h, H = new Float32Array(N * N + 4 * N), nr = new Int8Array((N * N + 4 * N) * 4);
    let c0 = 0; for (let y = 0; y < N; y++) { c0 += d[y * N]; let v = c0; for (let x = 0; x < N; x++) { if (x) v += d[y * N + x]; H[y * N + x] = ((v << 16) >> 16) / 50; } c0 = (c0 << 16) >> 16; }
    const at = (x, y) => H[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = (at(x - 1, y) - at(x + 1, y)) / 8, b = (at(x, y - 1) - at(x, y + 1)) / 8, l = 127 / Math.hypot(a, b, 1), i = (y * N + x) * 4; nr[i] = a * l; nr[i + 1] = l; nr[i + 2] = b * l; }
    for (let s = 0; s < 4; s++) for (let k = 0; k < N; k++) { const i = s === 0 ? k : s === 1 ? (N - 1) * N + k : s === 2 ? k * N : k * N + N - 1, o = N * N + s * N + k; H[o] = H[i] - 14; for (let q = 0; q < 3; q++) nr[o * 4 + q] = nr[i * 4 + q]; }
    out.H = H; out.n = nr; tr.push(H.buffer, nr.buffer);
    const ground = (x, z) => { x = Math.min(127.999, Math.max(0, x / 4)); z = Math.min(127.999, Math.max(0, z / 4)); const i = x | 0, j = z | 0, u = x - i, v = z - j; return (H[j * N + i] * (1 - u) + H[j * N + i + 1] * u) * (1 - v) + (H[j * N + N + i] * (1 - u) + H[j * N + N + i + 1] * u) * v; };
    // heights to stand on: 2 m cells, the ground or the roof above it
    const T = new Float32Array(256 * 256); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) T[y * 256 + x] = -99;
    const { rv, ri, rb, bz, bs, w, wb, wf } = f.sec;
    if (rv) {
      const nr_ = rv.length / 3, nw = w ? w.length / 7 : 0, nv = nr_ + nw * 4, P = new Float32Array(nv * 3), Q = new Int8Array(nv * 4), W = new Float32Array(nv * 2), I = new Uint8Array(nv * 4), D = new Uint16Array(nv * 2), X = new Uint32Array(ri.length + nw * 6);
      // the facade's top: the lowest eave of each building's outer walls
      const eave = new Float32Array(bz.length).fill(1e9), roofTop = new Float32Array(bz.length).fill(-1e9);
      for (let i = 0; i < nr_; i++) roofTop[rb[i]] = Math.max(roofTop[rb[i]], rv[i * 3 + 2] / U);
      let v = 0, q = 0;
      for (let i = 0; i < nr_; i++) { const b = rb[i]; P[v * 3] = rv[i * 3] / U; P[v * 3 + 1] = rv[i * 3 + 2] / U; P[v * 3 + 2] = rv[i * 3 + 1] / U; W[v * 2 + 1] = P[v * 3 + 1] - bz[b] / U; I[v * 4] = bs[b * 4]; I[v * 4 + 1] = bs[b * 4 + 1]; I[v * 4 + 2] = bs[b * 4 + 2]; I[v * 4 + 3] = 3; v++; }
      for (let t = 0; t < ri.length; t += 3) {
        let a = ri[t], b = ri[t + 1], c = ri[t + 2]; const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az, e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
        let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; const s = b; b = c; c = s; }
        const l = 127 / (Math.hypot(nx, ny, nz) || 1); for (const k of [a, b, c]) if (l < 1e6 && ny * l > 20) { Q[k * 4] = nx * l; Q[k * 4 + 1] = ny * l; Q[k * 4 + 2] = nz * l; } else if (!Q[k * 4 + 1]) Q[k * 4 + 1] = 127;
        X[q++] = a; X[q++] = b; X[q++] = c;
        // stamp the roof on the standing map
        const bx = P[b * 3], bzz = P[b * 3 + 2], cx = P[c * 3], cz = P[c * 3 + 2], den = (bzz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(den) < 1e-3) continue;
        const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) / 2)), i1 = Math.min(255, Math.ceil(Math.max(ax, bx, cx) / 2)), j0 = Math.max(0, Math.floor(Math.min(az, bzz, cz) / 2)), j1 = Math.min(255, Math.ceil(Math.max(az, bzz, cz) / 2));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = i * 2 + 1, z = j * 2 + 1, m = ((bzz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, n = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den; if (m > -.01 && n > -.01 && m + n < 1.01) { const y = m * ay + n * P[b * 3 + 1] + (1 - m - n) * P[c * 3 + 1]; if (y > T[j * 256 + i]) T[j * 256 + i] = y; } }
      }
      const F = new Float32Array(nw * 9);
      for (let i = 0; i < nw; i++) {
        const o = i * 7, x1 = w[o] / U, z1 = w[o + 1] / U, x2 = w[o + 2] / U, z2 = w[o + 3] / U, t1 = w[o + 4] / U, t2 = w[o + 5] / U, lo = w[o + 6] / U, b = wb[i], base = bz[b] / U, fl = wf[i], L = Math.hypot(x2 - x1, z2 - z1), nx = -(z2 - z1) / L, nz = (x2 - x1) / L;
        // outside is on the right walking 1 -> 2 seen from above with north up; here z runs south
        const top = Math.min(t1, t2) - base, g = fl === 1 ? base : Math.max(base - 1, Math.min(ground((x1 + x2) / 2 + nx, (z1 + z2) / 2 + nz), base + Math.max(0, top - 5)));
        const s = v; for (const [x, z, y, u] of [[x1, z1, lo, 0], [x2, z2, lo, L], [x2, z2, t2, L], [x1, z1, t1, 0]]) {
          P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z; Q[v * 4] = nx * 127; Q[v * 4 + 2] = nz * 127; W[v * 2] = u; W[v * 2 + 1] = y - g; I[v * 4] = bs[b * 4]; I[v * 4 + 1] = bs[b * 4 + 1]; I[v * 4 + 2] = bs[b * 4 + 2]; I[v * 4 + 3] = fl; D[v * 2] = Math.min(65535, L * 100); D[v * 2 + 1] = Math.max(0, Math.min(65535, (Math.min(t1, t2) - g) * 100)); v++; }
        X[q++] = s; X[q++] = s + 1; X[q++] = s + 2; X[q++] = s; X[q++] = s + 2; X[q++] = s + 3;
        F.set([x1 + x0, z1 + z0, x2 + x0, z2 + z0, g, Math.min(t1, t2), lo, b, fl], i * 9);
      }
      out.b = { P, Q, W, I, D, X }; out.F = F; out.bs = bs.slice(); tr.push(P.buffer, Q.buffer, W.buffer, I.buffer, D.buffer, X.buffer, F.buffer, out.bs.buffer);
    }
    out.T = T; tr.push(T.buffer);
    if (f.sec.tp) { const n = f.sec.tp.length / 3, p = new Float32Array(n * 3), a = new Uint8Array(f.sec.ta.length); for (let i = 0; i < n; i++) { p[i * 3] = f.sec.tp[i * 3] / 100 + x0; p[i * 3 + 1] = f.sec.tp[i * 3 + 2] / 50 - 20; p[i * 3 + 2] = f.sec.tp[i * 3 + 1] / 100 + z0; } a.set(f.sec.ta); out.tp = p; out.ta = a; tr.push(p.buffer, a.buffer); }
    if (f.sec.q) { const c = f.sec.q, n = c.length / 6, p = new Float32Array(n * 12), x = []; for (let i = 0; i < n; i++) { const o = i * 6, a = [c[o] / U, c[o + 1] / U, c[o + 2] / U, c[o + 3] / U, c[o + 4] / U, c[o + 5] / U]; p.set([a[0], -4, a[1], a[2], -4, a[3], a[2], a[5] + .02, a[3], a[0], a[4] + .02, a[1]], i * 12); x.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); } out.q = p; out.qi = new Uint32Array(x); tr.push(p.buffer, out.qi.buffer); }
    postMessage(out, tr);
  } catch (err) { postMessage({ id, kind, err: String(err) }); }
};
