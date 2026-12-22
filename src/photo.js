// Real facades round the Vieux-Port: open street photos, straightened, laid on real relief measured from the same photos (tools/relief.py, model.py, atlas.py).
// A front is a run of coplanar wall. Its record: o origin, u along, n outwards, y0/yt bottom and top of its picture, runs of wall with their own top line,
// openings (windows, loggias, doors, shops) that go in, and parts (ledges, balconies, shutters, awnings) that stand out.
import * as THREE from 'three';
import { makeMaterial, U } from './shading.js';
import { cutWalls, ROOM } from './facade.js';

// what a surface is made of
export const M = { wall: 0, pane: 1, back: 2, solid: 3, shop: 4, room: 5, iron: 6, louvre: 7, cloth: 8, door: 9, paint: 10, leaf: 11 };
const VS = /* glsl */`
in vec3 aN; in vec2 aT; in vec4 aR; in vec4 aC; out vec3 vW; out vec3 vN; out vec2 vT; flat out vec4 vR; out vec4 vC; out vec2 vL; in vec2 aL;
void main(){ vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; vN = aN; vT = aT; vR = aR; vC = aC; vL = aL; gl_Position = projectionMatrix*viewMatrix*w; }`;
const IRON = /* glsl */`
// wrought iron as cover: p.x along, p.y up, both in metres; h the height of the rail; k picks the pattern
float ring(vec2 p, float r, float w){ return abs(length(p) - r) - w; }
float iron(vec2 p, float h, float k){
  float d = min(abs(p.y - h + .02) - .022, min(abs(p.y - .06) - .012, abs(p.y - h + .13) - .008)), e;
  if (k < .5){ float x = abs(fract(p.x/.115) - .5)*.115; d = min(d, max(x - .0075, max(p.y - h, .05 - p.y))); }
  else {
    float c = .36, x = (fract(p.x/c) - .5)*c, a = abs(x), m = h*.5 - .03; e = min(a - .007, abs(a - c*.5) - .007); d = min(d, max(e, max(p.y - h, .05 - p.y)));
    vec2 q = vec2(a - .09, p.y - m); e = min(ring(q, .078, .006), ring(q - vec2(0., .158), .06, .006)); e = min(e, ring(q + vec2(0., .158), .06, .006)); e = min(e, ring(q, .032, .008));
    if (k > 1.5) e = min(e, abs(abs(q.y)*.7 + abs(q.x)*1.1 - .10)*.8 - .006); d = min(d, max(e, max(p.y - h + .1, .07 - p.y)));
    d = min(d, ring(vec2(a - .045, p.y - h + .075), .034, .005)); d = min(d, ring(vec2(a - .135, p.y - h + .075), .034, .005));
  }
  return d;
}
float ironCover(vec2 p, float h, float k){ vec2 f = fwidth(p); float w = max(max(f.x, f.y)*.75, .0008), c = clamp(.5 - iron(p, h, k)/w, 0., 1.); return mix(c, k < .5 ? .22 : .42, smoothstep(.03, .10, w)); }`;
const FS = /* glsl */`
in vec3 vW; in vec3 vN; in vec2 vT; flat in vec4 vR; in vec4 vC; in vec2 vL; out vec4 o; uniform sampler2D uPage, uDet; uniform vec4 uRect; uniform vec2 uTexel;
vec3 pic(vec2 t){ return texture(uPage, uRect.xy + t*uRect.zw).rgb; }
float lum(vec3 c){ return dot(c, vec3(.3, .6, .1)); }
${ROOM}
void main(){
  int m = int(vC.a*255. + .5); vec3 n = normalize(vN), v = uEye - vW; float dist = length(v); v /= dist; if (dot(n, v) < 0. && m == ${M.cloth}) n = -n; vec2 px2 = fwidth(vL); float px = max(px2.x, px2.y);
  vec3 a = pic(vT); float ao = 1., gloss = 0., near = smoothstep(.022, .005, px), sun = 1.; vec3 em = vec3(0.); vec3 T = vec3(n.z, 0., -n.x); T = dot(T, T) > .01 ? normalize(T) : vec3(1., 0., 0.); vec3 B = cross(n, T);
  bool photo = m <= ${M.back} || m == ${M.door};
  if (photo && near > .01){                                              // the photo's own light and dark, read as small relief
    vec2 e = uTexel; float l0 = lum(a), hx = lum(pic(vT + vec2(e.x, 0.))) - lum(pic(vT - vec2(e.x, 0.))), hy = lum(pic(vT - vec2(0., e.y))) - lum(pic(vT + vec2(0., e.y))); float k = (m == ${M.wall} ? 1.1 : .5)/(l0 + .12)*near;
    n = normalize(n - clamp(hx*k, -.55, .55)*T - clamp(hy*k, -.55, .55)*B);
  }
  if (m == ${M.wall} || m == ${M.solid}){                                 // grain finer than the photo
    if (m == ${M.solid}) a = vC.rgb*(.86 + .28*texture(uNoise, vL*.7).g);
    vec4 d = texture(uDet, vL/1.6), d2 = texture(uDet, vL.yx/.43 + .3); float k = smoothstep(.02, .004, px); a *= 1. + ((d.b - .5)*.55 + (d2.b - .5)*.35)*k; vec2 nd = ((d.xy - .5)*1.3 + (d2.xy - .5)*.8)*k; n = normalize(n + nd.x*T + nd.y*B);
  } else if (m == ${M.pane} || m == ${M.back} || m == ${M.door}){
    float l = lum(a), gl = m == ${M.pane} ? smoothstep(.30, .12, l) : m == ${M.back} ? smoothstep(.10, .03, l)*.45 : 0.; vec3 gn = normalize(vN); float wob = texture(uNoise, vW.xz*.35 + vW.y*.21).r - .5; vec3 r = reflect(-v, normalize(gn + vec3(wob*.02, wob*.015, 0.)));
    float f = .04 + .96*pow(1. - max(dot(gn, v), 0.), 5.); em += envSpec(r, .06, vW)*f*gl + uSunCol*shadow(vW, gn)*sunSpec(vec3(.04), .07, gn, v)*gl; n = mix(n, gn, gl); a *= 1. - .25*gl;
    float on = step(hash1(vR.w*7.13 + floor(uTime/61. + vR.w*9.)), .20)*smoothstep(.25, 1., uNight), h4 = hash1(vR.w + 4.); vec2 q = vL/max(vR.yz, vec2(.1));   // a few rooms with their lamp on, warm and uneven, half drawn curtains
    if (m != ${M.door} && on > 0.){ float cu = smoothstep(.12 + .3*h4, .42 + .06*h4, abs(q.x - .5) + .012*sin(vL.x*46.)), lampy = exp(-3.2*length((q - vec2(.3 + .4*h4, .72))*vec2(.8, 1.1))); em += on*mix(vec3(1., .52, .20), vec3(1., .74, .46), h4)*(.035 + .30*lampy + .10*cu)*(.35 + 1.1*min(a, .8))*(.5 + .8*hash1(vR.w + 8.))*(m == ${M.back} ? .55 : 1.); }
    ao = .9;
  } else if (m == ${M.shop}){                                             // shop glass in a slim frame
    vec2 s = vR.yz, q = vL; float bays = max(1., floor(s.x/1.35 + .5)), bw = s.x/bays, x = mod(q.x, bw), bi = floor(q.x/bw), dr = step(abs(bi - floor(bays*hash1(vR.w))), .1), tr = s.y > 2.7 ? 2.25 : 9.;
    vec2 e = max(px2, vec2(.002)); float fr = clamp((.045 + .02*dr - min(x, bw - x))/e.x + .5, 0., 1.); fr = max(fr, clamp((.06 - min(s.y - q.y, 9.))/e.y + .5, 0., 1.)); fr = max(fr, clamp((mix(.42, .16, dr) - q.y)/e.y + .5, 0., 1.)); fr = max(fr, clamp((.035 - abs(q.y - tr))/e.y + .5, 0., 1.));
    float hd = dr*clamp((.018 - abs(x - bw*.82))/e.x + .5, 0., 1.)*step(.95, q.y)*step(q.y, 1.35); vec3 vi = -v, d = vec3(dot(vi, T), vi.y, -dot(vi, normalize(vN))); vec3 rc = room(q, s, normalize(d), vR.w, smoothstep(.2, .9, uNight)); 
    vec3 r = reflect(-v, normalize(vN)); float f = .05 + .95*pow(1. - max(dot(normalize(vN), v), 0.), 5.); vec3 sk = envSpec(r, .05, vW); em = (rc*(1. - f)*.95 + sk*f)*(1. - fr);
    float hf = hash1(vR.w*3.7 + 1.); vec3 fc = hf < .3 ? vC.rgb*.5 : hf < .5 ? vec3(.05, .09, .075) : hf < .68 ? vec3(.17, .08, .035) : hf < .84 ? vec3(.40, .38, .34) : vec3(.12, .025, .03);
    a = fc*fr*(.8 + .3*smoothstep(0., .03, min(x, bw - x))); a = mix(a, vec3(.5, .47, .4), hd); em *= 1. - hd; gloss = .35*fr;
  } else if (m == ${M.louvre}){ float s = fract(vL.y/.058), k = smoothstep(.03, .010, px); a *= mix(1., .62 + .55*s, k); n = normalize(n + B*(s - .35)*.9*k); }
  else if (m == ${M.paint}){ float s = fract(vL.y/.058), k = smoothstep(.03, .010, px); a = vC.rgb*(.82 + .3*texture(uNoise, vL*.9 + vW.xz*.1).g)*mix(.86, .60 + .55*s, k); n = normalize(n + B*(s - .35)*.9*k); gloss = .12; }
  else if (m == ${M.leaf}){                                               // a panelled house door under a small light
    vec2 s = vR.yz, q = vL, c = vec2(s.x*.5, .8), g = vec2(abs(q.x - s.x*.5), q.y); float tr = s.y - .5, w = max(px, .002), b = 0., e = min(min(g.x - .02, s.x*.5 - .10 - g.x), min(fract(g.y/(tr/3.)) - .06, .94 - fract(g.y/(tr/3.)))*tr/3.);
    b = smoothstep(.0, .035, e); a = vC.rgb*(.75 + .35*b)*(.85 + .3*texture(uNoise, vL*vec2(2., .3)).g); if (abs(g.x) < .006 && q.y < tr) a *= .25; n = normalize(n + B*(.5 - fract(q.y/(tr/3.)))*.25*(1. - b)); gloss = .2;
    if (q.y > tr + .06 && g.x < s.x*.5 - .08 && q.y < s.y - .06){ a = vec3(.02); vec3 r = reflect(-v, normalize(vN)); em = envSpec(r, .06, vW)*(.05 + .95*pow(1. - max(dot(normalize(vN), v), 0.), 5.)) + vec3(1., .7, .4)*.12*uNight; }
  }
  else if (m == ${M.cloth}) a = vC.rgb*.55*(.9 + .2*texture(uNoise, vL*.5).r);
  else if (m == ${M.iron}){ a = vC.rgb*(.8 + .4*texture(uNoise, vL*3.).g); gloss = .25; }
  else if (m == ${M.room}){ a = vC.rgb; ao = .55; }
  ao *= vR.x;
  float sh = shadow(vW, normalize(vN)); vec3 c = (m == ${M.cloth} ? leafLit(a, n, vW, sh, ao) : m == ${M.iron} ? pbr(a, .5, .2, n, vW, sh, ao) : pbr(a, mix(.88, .35, gloss), 0., n, vW, sh, ao)) + em;
  o = vec4(haze(c, vW), 1.);
}`;
const FS_IRON = /* glsl */`
in vec3 vW; in vec3 vN; in vec2 vT; flat in vec4 vR; in vec4 vC; in vec2 vL; out vec4 o; ${IRON}
void main(){ float k = ironCover(vL, vR.y, vR.z); if (k < .02) discard; vec3 n = normalize(vN), v = normalize(uEye - vW); if (dot(n, v) < 0.) n = -n; vec3 a = vC.rgb*(.75 + .5*texture(uNoise, vL*2.3).g); o = vec4(haze(lit(a, n, vW, shadow(vW, n), 1., .2), vW), k); }`;
const DEPTH_IRON = /* glsl */`in vec3 vW; in vec3 vN; in vec2 vT; flat in vec4 vR; in vec4 vC; in vec2 vL; out vec4 o; ${IRON}
void main(){ if (ironCover(vL, vR.y, vR.z) < .22 + .5*fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))*step(.02, fwidth(vL.x))) discard; o = vec4(1.); }`;

const rnd = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
/** Collects quads in a front's own frame: s along, y up, d outwards. */
export class Sheet {
  constructor(f) { this.f = f; this.P = []; this.N = []; this.T = []; this.R = []; this.C = []; this.L = []; this.X = []; this.n = 0; }
  at(s, y, d) { const { o, u, n } = this.f; return [o[0] + u[0] * s + n[0] * d, y, o[1] + u[1] * s + n[1] * d]; }
  /** p: corners [s, y, d] anticlockwise from the lower left as seen from its front; o: { m, c, ao, t: picture places [s, y] (default the corners'), l: metre places, r } */
  poly(p, { m = M.wall, c = [1, 1, 1], ao = 1, t, l, r = [0, 0, 0], n } = {}) {
    const q = p.map(a => this.at(...a)), f = this.f; if (!n) { const a = q[0], b = q[1], e = q[q.length - 1], x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y = [e[0] - a[0], e[1] - a[1], e[2] - a[2]]; n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; const k = Math.hypot(...n) || 1; n = n.map(v => v / k); }
    p.forEach((a, i) => { const [ts, ty] = t ? t[i] : a, [ls, ly] = l ? l[i] : a; this.P.push(...q[i]); this.N.push(...n); this.T.push(Math.min(.9995, Math.max(.0005, ts / f.L)), Math.min(.9995, Math.max(.0005, (f.yt - ty) / (f.yt - f.y0)))); this.R.push(Array.isArray(ao) ? ao[i] : ao, ...r); this.C.push(c[0], c[1], c[2], m / 255); this.L.push(ls, ly); });
    for (let i = 1; i < p.length - 1; i++) this.X.push(this.n, this.n + i, this.n + i + 1); this.n += p.length; return this;
  }
  /** a block standing out from the wall between depths d0 and d1: its face shows the picture, its sides carry the edge on */
  block(s0, s1, y0, y1, d0, d1, o = {}) {
    const z = d1 - d0, e = .02, T = o.m === undefined || o.m === M.wall || o.m === M.louvre, q = (a, b) => T ? { t: a, l: b } : { l: b };
    this.poly([[s0, y0, d1], [s1, y0, d1], [s1, y1, d1], [s0, y1, d1]], o);
    this.poly([[s0, y1, d1], [s1, y1, d1], [s1, y1, d0], [s0, y1, d0]], { ...o, ...q([[s0, y1 - e], [s1, y1 - e], [s1, y1 - e - z * .2], [s0, y1 - e - z * .2]], [[s0, 0], [s1, 0], [s1, z], [s0, z]]) });
    this.poly([[s0, y0, d0], [s1, y0, d0], [s1, y0, d1], [s0, y0, d1]], { ...o, ao: [.45, .45, .8, .8], ...q([[s0, y0 + e], [s1, y0 + e], [s1, y0 + e + z * .2], [s0, y0 + e + z * .2]], [[s0, 0], [s1, 0], [s1, z], [s0, z]]) });
    this.poly([[s0, y0, d0], [s0, y0, d1], [s0, y1, d1], [s0, y1, d0]], { ...o, ...q([[s0 + z * .3, y0], [s0 + e, y0], [s0 + e, y1], [s0 + z * .3, y1]], [[0, y0], [z, y0], [z, y1], [0, y1]]) });
    this.poly([[s1, y0, d1], [s1, y0, d0], [s1, y1, d0], [s1, y1, d1]], { ...o, ...q([[s1 - e, y0], [s1 - z * .3, y0], [s1 - z * .3, y1], [s1 - e, y1]], [[0, y0], [z, y0], [z, y1], [0, y1]]) }); return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry(), F = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); F('position', this.P, 3); F('aR', this.R, 4); F('aL', this.L, 2); F('aT', this.T, 2);
    g.setAttribute('aN', new THREE.BufferAttribute(Int8Array.from(this.N, v => Math.round(v * 127)), 3, true)); g.setAttribute('aC', new THREE.BufferAttribute(Uint8Array.from(this.C, v => Math.round(Math.min(1, Math.max(0, v)) * 255)), 4, true)); g.setIndex(this.X); g.computeBoundingSphere();
    for (const k in g.attributes) g.attributes[k].onUpload(function () { this.array = null; }); return g;
  }
}
/** The picture's wall colour carried onto a reveal: mirror the strip beside the opening. */
function reveal(A, h, top) {
  const [s0, s1, y0, y1, d, , arch] = h, w = Math.min(d, .5), g = .03, D = -d, b = h.base; const ao = [.95, .5, .5, .95];
  A.poly([[s0, y0, b], [s0, y0, b + D], [s0, y1 - (arch || 0), b + D], [s0, y1 - (arch || 0), b]], { ao, t: [[s0 - g, y0], [s0 - g - w, y0], [s0 - g - w, y1], [s0 - g, y1]], l: [[0, y0], [d, y0], [d, y1], [0, y1]] });
  A.poly([[s1, y0, b + D], [s1, y0, b], [s1, y1 - (arch || 0), b], [s1, y1 - (arch || 0), b + D]], { ao: [.5, .95, .95, .5], t: [[s1 + g + w, y0], [s1 + g, y0], [s1 + g, y1], [s1 + g + w, y1]], l: [[d, y0], [0, y0], [0, y1], [d, y1]] });
  A.poly([[s0, y0, b], [s1, y0, b], [s1, y0, b + D], [s0, y0, b + D]], { ao: [1, 1, .7, .7], t: [[s0, y0 - g], [s1, y0 - g], [s1, y0 - g - w * .3], [s0, y0 - g - w * .3]], l: [[s0, 0], [s1, 0], [s1, d], [s0, d]] });
  if (!arch) A.poly([[s0, y1, b + D], [s1, y1, b + D], [s1, y1, b], [s0, y1, b]], { ao: [.4, .4, .75, .75], t: [[s0, y1 + g + w * .5], [s1, y1 + g + w * .5], [s1, y1 + g], [s0, y1 + g]], l: [[s0, d], [s1, d], [s1, 0], [s0, 0]] });
  else {                                                                  // an arch: soffit and the wall left in the corners
    const K = 14, c = (s0 + s1) / 2, r = (s1 - s0) / 2, p = i => { const a = Math.PI * (1 - i / K); return [c + Math.cos(a) * r, y1 - arch + Math.sin(a) * arch]; };
    for (let i = 0; i < K; i++) { const [a, e] = p(i), [k, f] = p(i + 1), m = (a + k) / 2 < c ? s0 : s1; A.poly([[a, e, b + D], [k, f, b + D], [k, f, b], [a, e, b]], { ao: [.45, .45, .85, .85], t: [[a, e + g + w * .5], [k, f + g + w * .5], [k, f + g], [a, e + g]], l: [[a, d], [k, d], [k, 0], [a, 0]] }); A.poly([[a, e, b], [k, f, b], [k, y1, b], [a, y1, b]], { n: [A.f.n[0], 0, A.f.n[1]] }); }
  }
}
const topAt = (R, s) => { const T = R.top; for (let i = 1; i < T.length; i++) if (s <= T[i][0] + 1e-4) { const [a, p] = T[i - 1], [b, q] = T[i]; return b - a < 1e-4 ? Math.max(p, q) : p + (q - p) * (s - a) / (b - a); } return T[T.length - 1][1]; };
/** One stretch of wall with its holes: cut into cells along every edge, equal neighbours joined. */
function wall(A, R, H) {
  const cl = (v, a, b) => Math.min(b, Math.max(a, v)), hs = H.filter(h => h[1] > R.s0 + .02 && h[0] < R.s1 - .02), low = Math.min(...R.top.map(t => t[1])), uniq = a => [...new Set(a.map(v => Math.round(v * 1000) / 1000))].sort((a, b) => a - b);
  const xs = uniq([R.s0, R.s1, ...R.top.map(t => t[0]), ...hs.flatMap(h => [cl(h[0], R.s0, R.s1), cl(h[1], R.s0, R.s1)])]), ys = uniq([R.y0, low, ...hs.flatMap(h => [h[2], h[3]])]).filter(y => y >= R.y0 - 1e-3 && y <= low + 1e-3), b = R.d;
  for (let j = 0; j < ys.length - 1; j++) { let from = -1; const y0 = ys[j], y1 = ys[j + 1], my = (y0 + y1) / 2; if (y1 - y0 < 1e-3) continue;
    for (let i = 0; i < xs.length; i++) { const mx = (xs[i] + xs[i + 1]) / 2, full = i < xs.length - 1 && !hs.some(h => mx > h[0] && mx < h[1] && my > h[2] && my < h[3]); if (full && from < 0) from = i; if (!full && from >= 0) { A.poly([[xs[from], y0, b], [xs[i], y0, b], [xs[i], y1, b], [xs[from], y1, b]]); from = -1; } } }
  for (let i = 0; i < xs.length - 1; i++) { const p = topAt(R, xs[i] + 1e-3), q = topAt(R, xs[i + 1] - 1e-3); if (p > low + .01 || q > low + .01) A.poly([[xs[i], low, b], [xs[i + 1], low, b], [xs[i + 1], q, b], [xs[i], p, b]]); }
}
/** Everything a front is built of: A plain surfaces, I pierced iron. */
export function buildFront(f) {
  const A = new Sheet(f), I = new Sheet(f), base = (s, y) => { let r = f.runs[0]; for (const q of f.runs) if (s >= q.s0 - .01 && s <= q.s1 + .01 && (y === undefined || (y > q.y0 - .3 && y < topAt(q, s) + .3))) return q; for (const q of f.runs) if (Math.abs(s - (q.s0 + q.s1) / 2) < Math.abs(s - (r.s0 + r.s1) / 2)) r = q; return r; };
  f.open.forEach((h, i) => { h.run = base((h[0] + h[1]) / 2, (h[2] + h[3]) / 2); h.base = h.run.d; h.id = i + (f.id % 977) * .37; });
  for (const R of f.runs) wall(A, R, f.open.filter(h => h.run === R));
  const rs = [...f.runs].sort((a, b) => a.s0 - b.s0);                      // the steps between stretches at different depths
  for (const a of rs) for (const b of rs) { if (a === b || Math.abs(a.s1 - b.s0) > .8 || Math.abs(a.d - b.d) < .01) continue; const s = b.d > a.d ? b.s0 : a.s1, y0 = Math.max(a.y0, b.y0), y1 = Math.min(topAt(a, a.s1), topAt(b, b.s0)), lo = Math.min(a.d, b.d), hi = Math.max(a.d, b.d), z = hi - lo; if (y1 < y0 + .05) continue; if (b.d > a.d) A.poly([[s, y0, lo], [s, y0, hi], [s, y1, hi], [s, y1, lo]], { t: [[s + z, y0], [s, y0], [s, y1], [s + z, y1]], l: [[0, y0], [z, y0], [z, y1], [0, y1]] }); else A.poly([[s, y0, hi], [s, y0, lo], [s, y1, lo], [s, y1, hi]], { t: [[s, y0], [s - z, y0], [s - z, y1], [s, y1]], l: [[0, y0], [z, y0], [z, y1], [0, y1]] }); }
  if (f.one) for (const R of f.runs) for (const [e, s] of [[0, R.s0], [1, R.s1]]) { if (Math.abs(s - (e ? f.L : 0)) > .3) continue; const z = 1.4, t = topAt(R, s), a = R.d, b = a - z; if (e) A.poly([[s, R.y0, a], [s, R.y0, b], [s, t, b], [s, t, a]], { t: [[s, R.y0], [s - z, R.y0], [s - z, t], [s, t]], l: [[0, R.y0], [z, R.y0], [z, t], [0, t]] }); else A.poly([[s, R.y0, b], [s, R.y0, a], [s, t, a], [s, t, b]], { t: [[s + z, R.y0], [s, R.y0], [s, t], [s + z, t]], l: [[0, R.y0], [z, R.y0], [z, t], [0, t]] }); }
  for (const h of f.open) {
    const [s0, s1, y0, y1, d, kind, arch] = h, b = h.base - d, w = s1 - s0, H = y1 - y0, r = [w, H, h.id], l = [[0, 0], [w, 0], [w, H], [0, H]]; reveal(A, h);
    if (kind === 'shop') A.poly([[s0, y0, b], [s1, y0, b], [s1, y1, b], [s0, y1, b]], { m: M.shop, c: h[7] || [.09, .09, .10], l, r });
    else if (d > .55) {                                                   // a loggia: the photo on its back wall, a shade deeper towards the corners, floor and rail
      A.poly([[s0, y0, b], [s1, y0, b], [s1, y1, b], [s0, y1, b]], { m: M.back, l, r, ao: [.85, .85, .6, .6] });
    } else A.poly([[s0, y0, b], [s1, y0, b], [s1, y1, b], [s0, y1, b]], { m: kind === 'door' ? (h[7] ? M.leaf : M.door) : M.pane, l, r, ...(h[7] ? { c: h[7] } : {}) });
    if (h[8]) rail(A, I, f, s0, s1, y0, h.base + (d > .55 ? -.08 : .06), h[8], h.id, d <= .55);
  }
  for (const p of f.out) {
    const [kind, s0, s1, y0, y1, d] = p, R = base((s0 + s1) / 2, y1 - .05), b = R.d;
    if (kind === 'ledge') { const h = y1 - y0; if (h > .16 && d > .12) { A.block(s0, s1, y0 + h * .55, y1, b, b + d); A.block(s0, s1, y0 + h * .22, y0 + h * .55, b, b + d * .66); A.block(s0, s1, y0, y0 + h * .22, b, b + d * .33); } else A.block(s0, s1, y0, y1, b, b + d); }
    else if (kind === 'slab') A.block(s0, s1, y0, y1, b, b + d);
    else if (kind === 'balcony') {
      const h = y1 - y0; A.block(s0, s1, y0 + h * .35, y1, b, b + d); A.block(s0 + .05, s1 - .05, y0, y0 + h * .35, b, b + d - .07);
      const n = Math.max(2, Math.round((s1 - s0) / 1.7) + 1); if (d > .4 && p[7] !== 0) for (let i = 0; i < n; i++) { const s = s0 + .14 + (s1 - s0 - .28) * i / (n - 1); A.block(s - .08, s + .08, y0 - .30, y0, b, b + d * .42); A.block(s - .08, s + .08, y0 - .14, y0, b + d * .42, b + d * .8); }
      rail(A, I, f, s0 + .03, s1 - .03, y1, b + d - .05, p[6] ?? 1, s0 + f.id, true, b);
    } else if (kind === 'stone') {                                         // a stone balustrade: plinth, balusters, handrail
      const h = 1.0, z = .26; A.block(s0, s1, y0, y1, b, b + d); A.block(s0, s1, y1, y1 + .16, b + d - z, b + d); A.block(s0, s1, y1 + h - .16, y1 + h, b + d - z - .02, b + d + .02);
      for (let s = s0; s < s1 - .1; s += .24) { const pier = Math.round((s - s0) / .24) % 8 === 0, w = pier ? .22 : .10; A.block(s + .02, s + .02 + w, y1 + .16, y1 + h - .16, b + d - z + (pier ? 0 : .08), b + d - (pier ? 0 : .08)); }
    } else if (kind === 'shutter') A.block(s0, s1, y0, y1, b, b + d, { m: M.louvre });
    else if (kind === 'awning') { const c = p[6] || [.6, .1, .1], t = y1, z = y0; A.poly([[s0, z, b + d], [s1, z, b + d], [s1, t, b + .06], [s0, t, b + .06]], { m: M.cloth, c }); A.poly([[s0, z - .2, b + d], [s1, z - .2, b + d], [s1, z, b + d], [s0, z, b + d]], { m: M.cloth, c }); A.poly([[s0, z, b + d], [s0, t, b + .06], [s0, z, b + .06]], { m: M.cloth, c }); A.poly([[s1, z, b + .06], [s1, t, b + .06], [s1, z, b + d]], { m: M.cloth, c }); }
    else if (kind === 'floor') A.poly([[s0, y1, d], [s1, y1, d], [s1, y1, p[6]], [s0, y1, p[6]]], { m: M.solid, c: [.40, .37, .33], l: [[s0, 0], [s1, 0], [s1, d - p[6]], [s0, d - p[6]]] });
    else if (kind === 'fascia') A.block(s0, s1, y0, y1, b, b + d, { m: M.solid, c: p[6] });
    else if (kind === 'sign') A.block(s0, s1, y0, y1, b, b + d);
    else if (kind === 'pipe') { const c = p[6] || [.42, .40, .36]; A.block(s0 - .045, s0 + .045, y0, y1, b + .03, b + .12, { m: M.solid, c }); }
  }
  // eaves: a stone or tile edge along the top of each stretch, so that no wall ends like cut card
  for (const R of f.runs) for (let i = 1; i < R.top.length; i++) { const [a, p] = R.top[i - 1], [b, q] = R.top[i]; if (b - a < .3 || R.eave === 0) continue; const e = R.eave || .2, h = .14, k = R.d; const c = R.ec || [.42, .40, .36], o = { m: M.solid, c };
    A.poly([[a, p - h, k + e], [b, q - h, k + e], [b, q + .02, k + e], [a, p + .02, k + e]], o); A.poly([[a, p + .02, k + e], [b, q + .02, k + e], [b, q + .02, k - .3], [a, p + .02, k - .3]], { ...o, l: [[a, 0], [b, 0], [b, e], [a, e]] }); A.poly([[a, p - h - .1, k], [b, q - h - .1, k], [b, q - h, k + e], [a, p - h, k + e]], { ...o, ao: [.6, .6, .85, .85] });
    A.poly([[a, p - h - .1, k], [a, p - h, k + e], [a, p + .02, k + e], [a, p + .02, k]], o); A.poly([[b, q - h, k + e], [b, q - h - .1, k], [b, q + .02, k], [b, q + .02, k + e]], o); }
  return { A, I };
}
/** An iron railing: a pierced sheet with a real handrail, returned to the wall at both ends. */
export function rail(A, I, f, s0, s1, y, d, style, id, ends, back) {
  const h = 1.0, c = [.035, .036, .04], k = style - 1, o = { m: M.iron, c, r: [h, k, id], ao: 1 }, z = back === undefined ? .12 : d - back;
  I.poly([[s0, y, d], [s1, y, d], [s1, y + h, d], [s0, y + h, d]], { ...o, l: [[0, 0], [s1 - s0, 0], [s1 - s0, h], [0, h]] });
  A.block(s0 - .02, s1 + .02, y + h - .03, y + h + .012, d - .025, d + .025, { m: M.iron, c }); 
  if (ends) for (const s of [s0, s1]) { I.poly([[s, y, d - z], [s, y, d], [s, y + h, d], [s, y + h, d - z]], { ...o, l: [[0, 0], [z, 0], [z, h], [0, h]] }); A.block(s - .02, s + .02, y + h - .03, y + h + .012, d - z, d, { m: M.iron, c }); }
}

const ironMaterial = () => IRONMAT ||= makeMaterial({ vs: VS, fs: FS_IRON, depthFs: DEPTH_IRON, side: THREE.DoubleSide, alphaToCoverage: true,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });   // coverage from alpha, yet the alpha kept says solid
let IRONMAT = null; const uDet = { value: null };
/** The same surfaces without a photo, for facadekit.js. */
export function kitMaterials() { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); t.needsUpdate = true; return { iron: ironMaterial(), solid: makeMaterial({ vs: VS, fs: FS, uniforms: { uPage: { value: t }, uRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uTexel: { value: new THREE.Vector2(.5, .5) }, uDet } }) }; }

const PAGES = './facades/';
const loadTex = (url, srgb = true, wrap) => new Promise((ok, no) => { const l = new THREE.ImageBitmapLoader(); l.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); l.load(url, b => { const t = new THREE.Texture(b); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.needsUpdate = true; ok(t); }, undefined, no); });
export async function makePhotoWalls(scene) {
  const d = await (await fetch(PAGES + 'fronts.json')).json(), group = new THREE.Group(); scene.add(group); cutWalls(d.cover);
  const [low, det] = await Promise.all([Promise.all(Array.from({ length: d.low }, (_, i) => loadTex(`${PAGES}low${i}.webp`))), loadTex(PAGES + 'plaster.webp', false, true)]), fronts = []; uDet.value = det;
  // one material for all the pierced iron, one a front for the rest (its picture)
  const iron = ironMaterial();
  for (const f of d.fronts) {
    const { A, I } = buildFront(f), S = d.size, [pg, x, y, w, h] = f.low, lo = { page: low[pg], rect: new THREE.Vector4(x / S, y / d.pageH[pg], w / S, h / d.pageH[pg]), px: new THREE.Vector2(1.2 / w, 1.2 / h) }, u = { uPage: { value: lo.page }, uRect: { value: lo.rect }, uTexel: { value: lo.px }, uDet };
    const m = new THREE.Mesh(A.geometry(), makeMaterial({ vs: VS, fs: FS, uniforms: u })); m.matrixAutoUpdate = false; group.add(m); const i = I.n ? new THREE.Mesh(I.geometry(), iron) : null; if (i) { i.matrixAutoUpdate = false; group.add(i); } const c = m.geometry.boundingSphere; fronts.push({ f, m, i, u, lo, c: c.center, r: c.radius, hi: null });
  }
  const sh = globalThis.M?.shadows; if (sh) for (const q of fronts) { sh.add(q.m); if (q.i) sh.add(q.i); }
  // sharp pictures for what is near, dropped again when far
  let busy = 0, bytes = 0, tick = 0; const MAX = 330e6;
  group.userData.stream = eye => {
    if (tick++ % 12) return; for (const q of fronts) { q.d = Math.max(0, q.c.distanceTo(eye) - q.r); if (q.i) q.i.visible = q.d < 330; }
    const want = fronts.filter(q => !q.hi && !q.wait && q.d < 190).sort((a, b) => a.d - b.d);
    for (const q of want) { if (busy >= 3) break; const size = q.f.w * q.f.h * 5.34; if (bytes + size > MAX) { const far = fronts.filter(p => p.hi && p.d > q.d + 25).sort((a, b) => b.d - a.d)[0]; if (!far) break; drop(far); if (bytes + size > MAX) continue; }
      busy++; q.wait = true; bytes += size; loadTex(`${PAGES}${q.f.id}.webp`).then(t => { busy--; q.wait = false; q.hi = t; q.u.uPage.value = t; q.u.uRect.value = new THREE.Vector4(0, 0, 1, 1); q.u.uTexel.value = new THREE.Vector2(1.2 / q.f.w, 1.2 / q.f.h); }, () => { busy--; bytes -= size; }); }
    for (const q of fronts) if (q.hi && q.d > 330) drop(q);
  };
  function drop(q) { bytes -= q.f.w * q.f.h * 5.34; q.hi.image.close?.(); q.hi.dispose(); q.hi = null; q.u.uPage.value = q.lo.page; q.u.uRect.value = q.lo.rect; q.u.uTexel.value = q.lo.px; }
  const first = fronts[0]?.m; if (first) first.onBeforeRender = () => {}; group.userData.fronts = fronts; group.userData.bytes = () => bytes; streams.push(group.userData.stream); return group;
}
export const streams = [];
