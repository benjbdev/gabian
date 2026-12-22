// Sea and sky.
import * as THREE from 'three';
import { makeMaterial, U, hooks } from './shading.js';

// ---------------------------------------------------------------- waves: two tiles of moving water, summed from real wave trains every frame
const TILES = [[5.3, 1, 34, 3], [61, 1, 20, 11]], NW = 44, WS = 256;                                        // metres across, shortest and longest wave number, seed
const waveMat = () => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { uW: { value: Array.from({ length: NW }, () => new THREE.Vector4()) } }, vertexShader: 'out vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `precision highp float; in vec2 u; out vec4 o; uniform vec4 uW[${NW}]; void main(){ vec2 s = vec2(0.); float h = 0.; for (int i = 0; i < ${NW}; i++){ vec4 w = uW[i]; float a = 6.2831853*dot(w.xy, u) - w.z, l = length(w.xy); s += w.xy/l*w.w*cos(a); h += w.w/l*sin(a); }
    s *= 1. + clamp(h*2.2, -.45, 1.2); o = vec4(s, dot(s, s), h); }` });                                     // crests sharper than troughs
// ---------------------------------------------------------------- rings and wakes, drawn from above into a map round the eye
const WK = 1024, WM = 120, MAXW = 128, rings = []; let ringN = 0;
/** Something touches the water at x, z: 0.3 a crumb, 1 a gull, 3 a dinghy's bow, 8 a ferry. Call it again and again along a path for a wake. */
export function addWake(x, z, strength = 1) { rings[ringN++ % MAXW] = { x, z, t: U.uTime.value, s: strength }; }
const uWk = { value: null }, uWkC = { value: new THREE.Vector3() };
function waterWork() {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), waveMat()); q.frustumCulled = false; scene.add(q);
  const T = TILES.map(([L, a, b, seed]) => {
    const rt = new THREE.WebGLRenderTarget(WS, WS, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 8 });
    let s = seed * 7919; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, W = []; let sum = 0;
    while (W.length < NW) { const l = a * Math.pow(b / a, Math.pow(rnd(), .8)), d = .75 + (rnd() + rnd() + rnd() - 1.5) * 1.75, x = Math.round(Math.cos(d) * l), y = Math.round(Math.sin(d) * l), n = Math.hypot(x, y); if (!n) continue;
      const k = n * 6.2832 / L, am = Math.pow(n, -.18) * (.6 + .8 * rnd()); sum += am * am / 2; W.push([x, y, Math.sqrt(9.81 * k + 7.3e-5 * k * k * k), am, rnd() * 6.2832]); }
    for (const w of W) w[3] /= Math.sqrt(sum); return { rt, W };                                              // total slope of one: the sea scales it
  });
  const wk = new THREE.WebGLRenderTarget(WK, WK, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); uWk.value = wk.texture;
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const A = new THREE.InstancedBufferAttribute(new Float32Array(MAXW * 4), 4); A.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aR', A);
  const ringM = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide, uniforms: { uC: uWkC },
    vertexShader: `in vec4 aR; uniform vec3 uC; out vec2 p; flat out vec2 a; void main(){ float r = 1.2 + aR.z*1.25 + sqrt(aR.w)*.6; p = position.xy*r; a = aR.zw; gl_Position = vec4((aR.xy + p - uC.xy)/${WM / 2}., 0., 1.); }`,
    fragmentShader: `precision highp float; in vec2 p; flat in vec2 a; out vec4 o; void main(){ float r = length(p) + 1e-3, r0 = a.x*(.55 + .10*sqrt(a.y)), wl = .30 + .16*a.x + .10*sqrt(a.y), w = wl*(.9 + a.x*.35), e = (r - r0)/w, k = exp(-e*e)*exp(-a.x*.62)*smoothstep(0., .12, a.x)/(1. + r*.35);
      float s = sin((r - r0)*6.2832/wl)*k*.34*sqrt(a.y), f = min(max(a.y - 1.4, 0.), 7.)*.11*exp(-r*r/(.25 + a.x*.5))*exp(-a.x*.55); o = vec4(p/r*s, f, s*s); }` })); ringM.frustumCulled = false; const rs = new THREE.Scene(); rs.add(ringM); let clean = false;
  let turn = 0; hooks.push((r, cam_) => {
    turn++; const t = U.uTime.value; r.setClearColor(0, 0);
    for (const { rt, W } of T) { if (turn > 4 && (turn & 1) === T.findIndex(q => q.rt === rt)) continue; const u = q.material.uniforms.uW.value; W.forEach((w, i) => u[i].set(w[0], w[1], (w[2] * t + w[4]) % 6.2831853, w[3])); r.setRenderTarget(rt); r.render(scene, cam); }
    let n = 0; const e = cam_.position; for (const w of rings) { if (!w) continue; const a = t - w.t, life = 5 + w.s * .8; if (a < 0 || a > life || Math.abs(w.x - e.x) > 75 || Math.abs(w.z - e.z) > 75) continue; A.setXYZW(n++, w.x, w.z, a, w.s * Math.min(1, (life - a) * .6)); }
    if (n || !clean) { const c = WM / WK * 8; uWkC.value.set(Math.round(e.x / c) * c, Math.round(e.z / c) * c, n ? 1 : 0); A.needsUpdate = true; g.instanceCount = n; r.setRenderTarget(wk); r.clear(); if (n) r.render(rs, cam); clean = !n; }
  });
  return T.map(t => ({ value: t.rt.texture }));
}

// ---------------------------------------------------------------- clouds: cover and shading taken from a real sky, lit here for the hour
const CLOUD = /* glsl */`uniform sampler2D uClouds; uniform vec3 uCld;
/** rgb light, a cover */
vec4 clouds(vec3 d, float lod){
  if (d.y < .004) return vec4(0.); float el = (1.5707963 - acosA(d.y))/1.3962634; if (el > .995) return vec4(0.);
  vec2 f = uSunH; float a = atan(dot(d.xz, vec2(-f.y, f.x)), dot(d.xz, f)); vec4 t = textureLod(uClouds, vec2(.60 + a/6.2831853 + uTime*.000012, el), lod);
  float s = max(dot(d, uSun), 0.), thin = 1. - t.g, sh = t.r*1.1; vec3 L = uCld*(.10 + .62*sh*sh*sh)*(1. + thin*1.6*pow(s, 8.)) + uAmb*(1.0 + .5*sh) + uBounce*.35;
  float ci = t.b*.55; vec3 C = uCld*.33*(1. + 1.5*pow(s, 6.)) + uAmb; float al = t.g + (1. - t.g)*ci; vec3 c = (L*t.g + C*ci*(1. - t.g))/max(al, 1e-3);
  return vec4(c*mix(1., .30, uNight), al*exp(-.030/(d.y + .012))); }`;
const uClouds = { value: null };

// ---------------------------------------------------------------- sea
const WFS = CLOUD + /* glsl */`in vec3 vW; out vec4 o; uniform sampler2D uSea, uCity, uWA, uWB, uWk, uPrev; uniform vec3 uWkC;
// the last frame, searched along the mirrored ray in even steps across the picture: rgb and how sure
uniform vec4 uRideS;
vec3 looks(vec2 u, vec2 sp, float j){ vec3 c = vec3(0.); for (int k = 0; k < 4; k++){ float y = (float(k) - 1.5 + j)*.25; vec2 q = vec2(u.x + sp.x*(k == 0 ? .125 : k == 1 ? -.375 : k == 2 ? .375 : -.125), min(u.y + y*sp.y, .998)); c += min(textureLod(uPrev, q, 0.).rgb, vec3(12.)); } return c*.25; }          // what one pixel of curved water takes in is much more than one pixel of the picture
vec4 mirror(vec3 p, vec3 r, float dit, vec2 sp){ int N = uCheap > .5 ? 15 : 26;
  if (uGIon < .5) return vec4(0.); vec4 a = uPVP*vec4(p + r*.05, 1.), e = uPVP*vec4(r, 0.); float T = 420.; if (e.w < 0.) T = min(T, (a.w*.8)/-e.w); if (a.w < .1) return vec4(0.);
  vec4 b = a + e*T; vec2 ua = a.xy/a.w*.5 + .5, ub = b.xy/b.w*.5 + .5, du = ub - ua; if (length(du) < 1e-5) return vec4(0.);
  vec2 lim = (step(0., du)*1. - ua)/(du + vec2(equal(du, vec2(0.)))*1e-6); float m = min(1., min(lim.x > 0. ? lim.x : 1., lim.y > 0. ? lim.y : 1.)), ka = 1./a.w, kb_ = 1./b.w, w0 = a.w, s0 = 0.;       // stop at the picture's edge
  for (int i = 0; i < N; i++){ float f = (float(i) + dit)/float(N), s = m*f*(.35 + .65*f); vec2 u = ua + du*s; float w = 1./mix(ka, kb_, s), z = textureLod(uGIz, u, 0.).r, g = w - z, y = p.y + r.y*T*s*w*kb_;                       // y: the ray's height here; the water itself must not answer
    if (g > 0. && g < (w - w0)*1.6 + .7 + z*.012 && uEye.y + (y - uEye.y)*z/w > .60 + z*.0045 && (z > uRideS.w || length((u - uRideS.xy)*vec2(1.78, 1.)) > uRideS.z)){ float lo = s0, hi = s; for (int k = 0; k < 5; k++){ float q = (lo + hi)*.5; if (1./mix(ka, kb_, q) > textureLod(uGIz, ua + du*q, 0.).r) hi = q; else lo = q; } u = ua + du*hi;
      vec2 ed = smoothstep(vec2(.5), vec2(.44), abs(u - .5)); return vec4(looks(u, sp, dit - .5), ed.x*smoothstep(1., .96, u.y)); }
    w0 = w; s0 = s; }
  if (m >= 1. && textureLod(uGIz, ub, 0.).r > b.w*.9){ vec2 ed = smoothstep(vec2(.5), vec2(.40), abs(ub - .5)); return vec4(looks(ub, sp, dit - .5), ed.x*smoothstep(1., .90, ub.y)); }                              // nothing in the way: the sky and the far shore as the picture has them, so that edges are clean from both sides
  return vec4(0.); }
void main(){
  vec3 v = uEye - vW; float d = length(v); v /= d; vec2 p = vW.xz, uv = (p + 5120.)/vec2(10240., 11264.); bool in_ = all(greaterThan(uv, vec2(0.))) && all(lessThan(uv, vec2(1.)));
  float shore = in_ ? (128. - texture(uSea, uv).r*255.)*.5 : 60.; if (shore < -6. && d > 40.) discard;
  float hb = 1. - smoothstep(0., 260., length(max(abs(p - vec2(-375., -1550.)) - vec2(1000., 1650.), 0.))), vp = 1. - smoothstep(0., 160., length(max(abs(p - vec2(140., -650.)) - vec2(520., 300.), 0.)));       // the docks lie still, the old port stiller
  mat2 R1 = mat2(.8, .6, -.6, .8), R2 = mat2(.28, -.96, .96, .28);
  float gust = texture(uNoise, R1*p*.0031 + uTime*vec2(.0016, .0011)).r*.5 + texture(uNoise, R2*p*.00083 + uTime*vec2(-.0005, .0004)).b*.5, gu2 = texture(uNoise, R2*p*.0137 + uTime*vec2(-.004, .0031)).g; gust = smoothstep(.26, .80, gust*.75 + mix(.5, gu2, smoothstep(3000., 300., d))*.36);           // cat's-paws
  float ka = mix(.105, mix(.066, .030, vp), hb)*(.30 + 1.25*gust), kb = mix(.075, mix(.015, .006, vp), hb);
  
  vec4 a = texture(uWA, p/5.3), b = texture(uWA, R1*p/17.3 + .3), w4 = texture(uWA, R2*p/1.61 + .7), c1, c2; float kf = mix(.080, mix(.052, .030, vp), hb)*(.36 + 1.0*gust*gust)*smoothstep(75., 8., d);          // w4: wavelets a hand wide, seen close by
  vec2 pw = p + 60.*(texture(uNoise, R1*p*.00041).rg - .5) + 22.*(texture(uNoise, R2*p*.0023).rb - .5); c1 = texture(uWB, pw/61.); c2 = texture(uWB, R2*pw/233. + .6); float fk = smoothstep(5000., 500., d);
  vec2 s = kf*(w4.xy*R2) + ka*(a.xy*.62 + (b.xy*R1)*.78) + kb*(c1.xy*fk + (c2.xy*R2)*.7*mix(.35, 1., fk)) + kb*(1. - fk)*1.5*(texture(uNoise, R1*p*.00061 + uTime*.0005).rb + texture(uNoise, R2*p*.00173 - uTime*.0011).gr - 1.); float var = kf*kf*max(w4.z - dot(w4.xy, w4.xy), 0.) + ka*ka*(max(a.z - dot(a.xy, a.xy), 0.)*.38 + max(b.z - dot(b.xy, b.xy), 0.)*.61) + kb*kb*(max(c1.z - dot(c1.xy, c1.xy), 0.) + max(c2.z - dot(c2.xy, c2.xy), 0.)*.5) + kb*kb*1.1*(1. - fk*fk) + ka*ka*.05 + 2e-5;
  float froth = 0.; if (uWkC.z > .5){ vec2 w = (p - uWkC.xy)/${WM}. + .5, e = abs(w - .5); float k = smoothstep(.5, .46, max(e.x, e.y)); if (k > 0.){ vec4 t = texture(uWk, w); s += t.xy*k; froth = t.z*k; var += t.w*.02*k; } }
  vec3 n = normalize(vec3(-s.x, 1., -s.y)); float nv = dot(n, v), sg = sqrt(var); if (nv < .02) n = normalize(n + v*(.02 - nv)); nv = clamp(dot(n, v), .02, 1.);
  float f = .02 + .98*pow(1. - nv, 5.*exp(-2.69*sg))/(1. + 22.7*pow(sg, 1.5));                           // rough water mirrors less at a slant
  // what comes up from below
  float n0 = texture(uNoise, p*.0009).r; vec3 deep = mix(vec3(.0035, .0210, .0400), vec3(.0055, .0280, .0440), n0), port = mix(vec3(.0085, .0200, .0170), vec3(.0115, .0250, .0215), n0); vec3 body = mix(deep, mix(vec3(.005, .022, .031), port, vp), hb);
  vec3 bed = in_ ? textureLod(uCity, uv, 1.5).rgb : vec3(0.); float shal = smoothstep(46., 3., shore)*(1. - hb*.92); body = mix(body, mix(vec3(.014, .120, .125), bed*1.2, .5), shal*.75); float turq = smoothstep(0., .05, bed.g - bed.r)*(1. - hb); body = mix(body, bed*vec3(.9, 1.5, 1.45) + vec3(0., .010, .012), in_ ? turq*.7 : 0.);
  body *= 1. + vp*.5*smoothstep(6., .5, shore);
  float sh = d < 2500. ? shadow(vW, vec3(0., 1., 0.)) : 1.; float open = nearLight(vW).a; vec3 c = body*(uAmb*1.2*open + uSunCol*max(uSun.y, 0.)*mix(.78, 1., sh))*(1. - f);
  // the mirror
  vec2 vh = v.xz/max(length(v.xz), 1e-3), sx = dFdx(s), sy = dFdy(s); vec2 sp = vec2((abs(dot(sx, vec2(-vh.y, vh.x))) + abs(dot(sy, vec2(-vh.y, vh.x))))*v.y, abs(dot(sx, vh)) + abs(dot(sy, vh))); sp = min(sp*vec2(1.2, 2.1) + vec2(0., sg*.55), vec2(.03, .06));
  float dit = dither(), ga = 6.2831853*fract(dit*5.7 + .31); vec2 js = s + sg*mix(.10, .28, smoothstep(15., 80., d))*sqrt(-log(max(1. - dit*.95, .02)))*vec2(cos(ga), sin(ga)); vec3 nr = normalize(vec3(-js.x, 1., -js.y)), r = reflect(-v, nr); r.y = abs(r.y) + .002; r = normalize(r);
  float ro = clamp(sqrt(sg*1.1), .04, .7); vec3 S = skyline(normalize(r + vec3(0., ro*.4, 0.)), ro, vW, hb*.16 + ro*.4*hb); vec4 cl = clouds(r, 2. + ro*5.); S = mix(S, cl.rgb, cl.a);
  if (d < 1500.){ vec4 m = mirror(vW, r, mix(.5, dither(), smoothstep(6., 50., d)*.6 + .4), sp); S = mix(S, m.rgb, m.a*smoothstep(1500., 900., d)*(1. - .75*smoothstep(.045, .13, sg))); }
  c += S*f;
  vec3 h = normalize(v + uSun); vec2 hs = h.xz/h.y + s; float vg = var + 1.8e-4, D = exp(-min(dot(hs, hs)/(2.*vg), 60.))/(6.2831853*vg), F = .02 + .98*pow(1. - clamp(dot(h, v), 0., 1.), 5.);
  c += min(uSunCol*3.14159*sh*D*F/(4.*max(nv, .06)*pow(h.y, 4.)), vec3(60.));
  // foam: along open shores, on the crests farther out, and where something has churned the water
  float lace = texture(uNoise, p*.31 + s*1.5).g*texture(uNoise, p*1.07 - uTime*.01).g*2.1, wash = smoothstep(3.6, .2, shore + 1.8*sin(uTime*.7 + texture(uNoise, p*.02).r*9.))*(1. - hb)*step(-3., shore);
  float cap = smoothstep(1.35, 2.3, c1.w*1.3 + c2.w*1.1 + gust*.5)*(1. - hb)*.6; float foam = clamp(max(max(wash, cap)*smoothstep(.38, .62, lace), min(froth, 1.)*smoothstep(.26, .74, lace + froth*.10)), 0., 1.);
  c = mix(c, vec3(.72)*(uAmb + uSunCol*max(uSun.y, .1)*sh), foam*.8*smoothstep(4000., 600., d));
  o = vec4(haze(c, vW), 0.);                                                                      // no alpha: post.js smooths water for longer
}`;
export function makeSea(uSea, uCity) {
  const [uWA, uWB] = waterWork(), geo = new THREE.RingGeometry(1, 90000, 48, 14), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y), q = Math.pow(r / 90000, 4) * 90000; p.setXYZ(i, x / r * q, 0, -y / r * q); } geo.computeBoundingSphere(); geo.boundingSphere.radius = 1e6;
  const m = new THREE.Mesh(geo, makeMaterial({ vs: 'out vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }', fs: WFS, uniforms: { uSea, uCity, uWA, uWB, uWk, uWkC, uClouds }, side: THREE.DoubleSide })); m.position.y = .5; m.frustumCulled = false; m.renderOrder = 5; m.userData.addWake = addWake; return m;
}

// ---------------------------------------------------------------- sky
const SFS = CLOUD + /* glsl */`in vec3 vD; out vec4 o;
vec3 smoothSky(vec3 d){ vec2 z = vec2(textureSize(uSky, 0)), q = skyUV(d)*z - .5, i = floor(q), f = q - i, f2 = f*f, f3 = f2*f, w0 = (1. - f)*(1. - f)*(1. - f)/6., w1 = (4. - 6.*f2 + 3.*f3)/6., w3 = f3/6., w2 = 1. - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3, h0 = (i - .5 + w1/g0)/z, h1 = (i + 1.5 + w3/g1)/z;
  return (textureLod(uSky, h0, 0.).rgb*g0.x + textureLod(uSky, vec2(h1.x, h0.y), 0.).rgb*g1.x)*g0.y + (textureLod(uSky, vec2(h0.x, h1.y), 0.).rgb*g0.x + textureLod(uSky, h1, 0.).rgb*g1.x)*g1.y; }
void main(){ vec3 d = normalize(vD); float s = dot(d, uSun); vec3 c = smoothSky(vec3(d.x, max(d.y, .0004), d.z)); 
  if (uNight > .3){ vec2 p = d.xz/(1. + d.y)*150.; vec2 i = floor(p); float h = hash2(i), m = hash2(i + 7.7); vec2 q = fract(p) - .5 - (vec2(hash2(i + 3.1), hash2(i + 5.3)) - .5)*.7; c += step(.988, h)*exp(-dot(q, q)*420.)*pow(m, 5.)*2.6*mix(vec3(1., .82, .62), vec3(.75, .86, 1.), fract(m*17.))*(uNight - .3)*smoothstep(.06, .5, d.y)*(.8 + .2*sin(uTime*3. + h*900.)); }
  vec3 sunL = uNight > .9 ? vec3(0.) : uSunCol; float an = acos(min(s, .99999999)); c += sunL*(.10*exp(-an*26.) + .5*exp(-an*150.));                       // the glare close round the sun
  float vis = 1.; if (uNight > .9){ float r = an/.0052; if (r < 1.2){ vec2 q = (d.xz - uSun.xz)/.0052; c += vec3(1., .96, .88)*1.1*(.62 + .5*texture(uNoise, q*.11 + .4).r)*smoothstep(1.05, .95, r); } } else c += sunL*90.*smoothstep(.0053, .0046, an)*smoothstep(-.004, .004, d.y);
  vec4 cl = clouds(d, 0.); if (cl.a > .002 && cl.a < .9){ float e = texture(uNoise, vec2(atan(d.z, d.x), asin(d.y))*2.3).g - .5; cl.a = clamp(cl.a + e*.22*cl.a*(1. - cl.a)*4., 0., 1.); }                         // finer edges than the photograph has
  o = vec4(mix(c, cl.rgb, cl.a), 1.); }`;
export function makeSky() {
  const l = new THREE.ImageBitmapLoader(), none = new THREE.DataTexture(new Uint8Array([200, 0, 0, 255]), 1, 1); none.needsUpdate = true; uClouds.value = none; l.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  // the file holds the sky from the horizon (last row) to 80 degrees up
  l.load('./light/clouds.webp', b => { const c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const x = c.getContext('2d'); x.translate(0, b.height); x.scale(1, -1); x.drawImage(b, 0, 0); const t = new THREE.Texture(c); t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; t.onUpdate = () => { b.close?.(); c.width = c.height = 1; t.onUpdate = null; }; uClouds.value = t; }, undefined, e => console.warn('clouds', e));
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), makeMaterial({ vs: 'out vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*vec4(mat3(viewMatrix)*position*30000., 1.); }', fs: SFS, uniforms: { uClouds }, side: THREE.BackSide, depthWrite: false, depthTest: false })); m.frustumCulled = false; m.renderOrder = -10; return m;
}
