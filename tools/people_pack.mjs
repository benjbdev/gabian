// Thins the bodies made by people.py to three levels of detail and packs them into one file.
// node people_pack.mjs <work> <out/people.bin> <path of meshoptimizer/index.js>
import fs from 'fs';
const [work, out, lib] = process.argv.slice(2), { MeshoptSimplifier: S, MeshoptEncoder: E } = await import(lib); await S.ready; await E.ready;
const names = JSON.parse(fs.readFileSync(work + '/cast.json')), head = [], bufs = []; let off = 0;
const put = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), o = off; bufs.push(b); off += b.length; if (off % 4) { const z = Buffer.alloc(4 - off % 4); bufs.push(z); off += z.length; } return o; };
const rd = (f, T) => { const b = fs.readFileSync(f); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
let sum = 0;
for (const n of names) {
  const f = work + '/' + n, meta = JSON.parse(fs.readFileSync(f + '.json')), P = rd(f + '.p', Float32Array), N = rd(f + '.n', Float32Array), U = rd(f + '.u', Uint16Array), R = rd(f + '.r', Uint8Array), A = rd(f + '.a', Uint8Array), B = rd(f + '.b', Uint8Array), W = rd(f + '.w', Uint8Array), I = rd(f + '.i', Uint32Array), K = rd(f + '.k', Uint8Array), nv = P.length / 3;
  // attributes that must survive thinning: normal, uv, garment
  const at = new Float32Array(nv * 6); for (let i = 0; i < nv; i++) { at.set([N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2] / 65535, U[i * 2 + 1] / 65535, R[i]], i * 6); }
  const thin = (ix, want, wn, fl, err = 1) => ix.length / 3 <= want ? ix : S.simplifyWithAttributes(ix, P, 3, at, 6, [wn, wn, wn, .6, .6, 1], null, Math.round(want) * 3, err, fl)[0];
  const part = meta.pieces.map((_, k) => { const o = []; for (let t = 0; t < K.length; t++) if (K[t] === k) o.push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]); return new Uint32Array(o); });
  const small = p => /teeth|eyelash|glasses|moustache/.test(p.name), cat = l => { const o = new Uint32Array(l.reduce((a, b) => a + b.length, 0)); let q = 0; for (const x of l) { o.set(x, q); q += x.length; } return o; };
  const keep = p => p.keep || (/shoes|sneakers|flat|sandals|maryjane/.test(p.name) ? 1000 : /glasses/.test(p.name) ? 400 : 2600), l0 = part.map((ix, k) => thin(ix, keep(meta.pieces[k]), .5, [])), t0 = l0.map(x => x.length / 3);
  const level = (from, total, wn, fl, skip) => { const s = meta.pieces.map((p, k) => skip(p) ? 0 : Math.sqrt(t0[k])), q = s.reduce((a, b) => a + b, 0); return from.map((ix, k) => s[k] ? thin(ix, total * s[k] / q, wn, fl) : new Uint32Array(0)); };
  const l1 = level(l0, 2100, .25, ['Permissive', 'Prune'], p => /teeth|eyelash/.test(p.name)), l2 = level(l1, 330, .1, ['Permissive', 'Prune'], p => /teeth|eyelash|low-poly|eyebrow|glasses|moustache/.test(p.name));
  const L = [l0, l1, l2].map(cat), remap = new Int32Array(nv).fill(-1); let m = 0; for (const i of L[0]) if (remap[i] < 0) remap[i] = m++; for (const l of L) for (const i of l) if (remap[i] < 0) remap[i] = m++;
  const p = new Int16Array(m * 4), nn = new Int8Array(m * 4), u = new Uint16Array(m * 2), b = new Uint8Array(m * 4), w = new Uint8Array(m * 4);
  for (let i = 0; i < nv; i++) { const j = remap[i]; if (j < 0) continue; for (let k = 0; k < 3; k++) { p[j * 4 + k] = Math.round(P[i * 3 + k] * 16000); nn[j * 4 + k] = Math.round(N[i * 3 + k] * 127); } p[j * 4 + 3] = R[i]; nn[j * 4 + 3] = A[i] >> 1; u.set(U.subarray(i * 2, i * 2 + 2), j * 2); b.set(B.subarray(i * 4, i * 4 + 4), j * 4); w.set(W.subarray(i * 4, i * 4 + 4), j * 4); }
  const ix = new Uint16Array(L.reduce((a, l) => a + l.length, 0)); let q = 0; const lods = L.map(l => { const s = q; for (const i of l) ix[q++] = remap[i]; return [s, l.length]; });
  const { pieces, ...rest } = meta; head.push({ ...rest, nv: m, at: { p: put(p), n: put(nn), u: put(u), b: put(b), w: put(w), i: put(ix) }, ni: ix.length, lods });
  sum += off; console.log(n, m, 'vertices;', lods.map(l => l[1] / 3).join(' / '), 'triangles;', pieces.map((p, k) => p.name.slice(-14) + ' ' + [l0, l1, l2].map(l => l[k].length / 3).join('/')).join(', '));
}
const j = Buffer.from(JSON.stringify({ skins: fs.readdirSync(work).filter(f => /^skin\d+\.png$/.test(f)).length, chars: head })), pad = Buffer.alloc((4 - j.length % 4) % 4, 32), h = Buffer.alloc(4); h.writeUInt32LE(j.length + pad.length); fs.writeFileSync(out, Buffer.concat([h, j, pad, ...bufs])); console.log((fs.statSync(out).size / 1e6).toFixed(2), 'MB');
