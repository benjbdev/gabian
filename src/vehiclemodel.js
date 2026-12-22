// The vehicles' bodies: baked meshes at three levels of detail, and the paint, glass, lamps, tyres and plates that cover them.
import * as THREE from 'three';
import { makeMaterial, U } from './shading.js';
import { load } from './format.js';

// One row per vehicle, 28 numbers: place and heading | slope pitch, slope roll, body pitch, body roll | colour, livery + metallic/2 |
// wheel turn, steer, brake, blinker (-1 left, 1 right, 2 both) | seed, plate, dirt, lamps on | two droppings (x, y, z, size)
export const ROW = 28;
const HEAD = 'out vec3 vW; out vec3 vN; out vec3 vO; out vec3 vL; out vec3 vH; out vec4 vC; flat out int vK; flat out int vT; flat out vec4 vP; flat out vec4 vD; flat out vec4 vE; flat out vec4 vS1; flat out vec4 vS2;';
const VS = /* glsl */`in vec4 aC; in vec4 aP; in vec4 aN; in vec4 iA, iB, iC, iD, iE, iF, iG; uniform float uQ; uniform vec4 uWh; uniform vec4 uWz; ${HEAD}
mat3 ry(float a){ float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); } mat3 rz(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); } mat3 rx(float a){ float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
void main(){ int w = int(aP.w + .5), t = w >> 5; vK = w & 31; vT = t; vec3 p = aP.xyz*uQ, n = aN.xyz; vL = p; vH = vec3(0.);
  if (t == 9 && iE.w < .5 || t == 10 && int(iC.w) != 3 || t == 11 && int(iC.w) != 2) p = vec3(0., .5, 0.);
  if (t > 0 && t < 9){ int q = t > 4 ? t - 4 : t; bool f = q < 3; vec3 c = vec3(f ? uWh.x : uWh.y, f ? uWh.z : uWz.z, (q == 1 || q == 3 ? -1. : 1.)*(f ? uWz.x : uWz.y)); p -= c; vH = p; if (t < 5){ mat3 r = rz(-iD.x); p = r*p; n = r*n; } if (f){ mat3 r = ry(iD.y); p = r*p; n = r*n; } p += c; }
  else { mat3 r = rz(iB.z)*rx(iB.w); vec3 c = vec3(0., .35, 0.); p = r*(p - c) + c; n = r*n; }
  mat3 R = ry(iA.w)*rz(iB.x)*rx(iB.y); vec4 W = vec4(R*p + iA.xyz, 1.); vW = W.xyz; vN = R*n; vO = aN.xyz; vC = vec4(aC.rgb*aC.rgb, aN.w); vP = iC; vD = iD; vE = iE; vS1 = iF; vS2 = iG; gl_Position = projectionMatrix*viewMatrix*W; }`;
const LIB = /* glsl */`in vec3 vW; in vec3 vN; in vec3 vO; in vec3 vL; in vec3 vH; in vec4 vC; flat in int vK; flat in int vT; flat in vec4 vP; flat in vec4 vD; flat in vec4 vE; flat in vec4 vS1; flat in vec4 vS2; uniform sampler2D uTxt; uniform vec4 uWh, uWz; uniform vec4 uDim; out vec4 o;
// what a shiny thing sees: sky and road from the shared light, and in a smooth surface the house fronts with their windows
vec3 around(vec3 r, float ro){ vec3 c = envSpec(r, ro, vW); if (ro > .25) return c; float az = atan(r.z, r.x) + vW.x*.004 + vW.z*.003, H = .17 + .16*hash1(floor(az*2.3)), y = r.y/H, k = smoothstep(1.03, .97, y)*smoothstep(-.02, .03, r.y); if (k <= 0.) return c;
  vec2 g = vec2(az*11.5, y*4.6), f = abs(fract(g) - .5), w2 = vec2(.05 + ro*1.2); float w = smoothstep(.24 + w2.x, .24 - w2.x, f.x)*smoothstep(.33 + w2.y, .33 - w2.y, f.y)*step(.0, y), h = hash2(floor(g) + 3.); vec3 wall = c*mix(vec3(1.06, 1., .90), vec3(.80, .74, .68), hash1(floor(az*2.3) + 5.)); wall = mix(wall, wall*(.30 + .35*h), w*.85) + vec3(1., .62, .28)*uNight*.16*w*step(.62, h); return mix(c, wall, k*(1. - ro*3.)); }
vec4 nz3(float f){ vec3 a = abs(vO); vec2 q = a.y > max(a.x, a.z) ? vL.xz : a.x > a.z ? vL.zy : vL.xy; return texture(uNoise, q*f + vE.x*7.); }                    // noise laid flat on whichever way the surface faces
float ggx(float nh, float a){ float a2 = a*a, d = nh*nh*(a2 - 1.) + 1.; return a2/(3.14159*d*d); }
float fres(float f0, float nv){ return f0 + (1. - f0)*pow(1. - nv, 5.); }
vec3 diffuse(vec3 alb, vec3 n, float sh, float ao){ return alb*uSunCol*max(dot(n, uSun), 0.)*sh + ambient(alb, n, vW, ao); }
// gull droppings: a ragged splash with a darker middle, spots round it and a run down steep faces
float splat(vec4 s, vec3 n, out float mid){ mid = 0.; if (s.w <= 0.) return 0.; vec3 d = vL - s.xyz; if (n.y < -.2) return 0.; float steep = 1. - smoothstep(.35, .85, n.y); vec2 q = vec2(d.x, d.z)*(1. - steep*.0); if (abs(d.y) > .35 || length(d) > s.w*2.6) return 0.; q = mix(q, vec2(d.x, d.y*.7), steep*step(abs(vO.x), .6)); q = mix(q, vec2(d.z, d.y*.7), steep*step(.6, abs(vO.x))); float sd = s.x*17.3 + s.z*31.7, r = length(q), a = atan(q.y, q.x);
  float e = s.w*(.60 + .55*texture(uNoise, vec2(cos(a), sin(a))*.16 + sd).r + .30*pow(max(sin(a*5. + sd*3. + 2.*sin(a*2. + sd)), 0.), 6.)*fract(sd*7. + floor(a*.8 + 3.)*.37)); float k = smoothstep(e, e - .006 - fwidth(r), r); mid = smoothstep(s.w*.42, s.w*.18, length(q - s.w*.12));
  for (int i = 0; i < 9; i++){ float h = hash1(float(i) + sd), g = hash1(float(i)*3.7 + sd); vec2 c = vec2(cos(h*6.28), sin(h*6.28))*s.w*(1. + g*1.5); k = max(k, smoothstep(.006 + g*.016, .003 + g*.010, length(q - c))); } return k; }
`;
const FS = LIB + /* glsl */`
void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; vec3 v = normalize(uEye - vW); float nv = max(dot(n, v), .001), ds = length(uEye - vW), ao = vC.a, sh = shadow(vW, n), px = max(length(fwidth(vL)), 1e-4), near = smoothstep(.02, .004, px); vec3 h = normalize(v + uSun), r = reflect(-v, n), em = vec3(0.), c; float nh = max(dot(n, h), 0.), nl = max(dot(n, uSun), 0.), so = clamp(ao*1.5 - .12 + min(r.y, 0.)*.35, .04, 1.);
  int k = vK; if (k == 25){ vec3 q = vL - vec3(.009, -.0185, 0.), m = normalize(vO); k = 1;                       // a scooter's one-piece shell: seat, inner side, underside and lamps by place
    if (q.x < .03 && q.x > -.57 && q.y > .615 + max(0., -.34 - q.x)*.25 && m.y > .12 && abs(q.z) < .165 || q.y < .315 && abs(q.z) < .30 || m.x < -.3 && q.x > .06 && q.y < .86 || q.y > .86 && abs(q.z) > .085) k = 5; else if (q.x > .30 && length((q.yz - vec2(.872, 0.))/vec2(.040, .075)) < 1. && m.x > .2) k = 6; else if (q.x < -.60 && abs(q.y - .60) < .05 && m.x < -.2) k = 7; }
  int liv = int(vP.w); float met = fract(vP.w)*2.; vec3 a = vC.rgb; float mid, mid2, s1 = splat(vS1, n, mid), s2 = splat(vS2, n, mid2), sp = max(s1, s2);
  float nz = nz3(.5).r, nf = nz3(1.7).r; float grime = clamp(vE.z*(smoothstep(.62, .10, vL.y + (nz - .5)*.35)*.62 + smoothstep(.6, .95, nz)*.05 + .02) + vE.z*.20*smoothstep(.45, .8, nf)*smoothstep(.6, .2, vL.y), 0., .7); vec3 mud = vec3(.17, .148, .12);
  if (k == 1 || k == 20 || k == 23){                                       // lacquered paint
    a = vP.rgb; if (k == 20) a = vC.rgb; if (k == 23){ float w = fract(vE.x*7.3); a = w < .4 ? vec3(.02, .34, .33) : w < .7 ? vec3(.018) : vec3(.55, .16, .02); met = 0.; }
    float gl = 1.; if (k == 1 && liv == 8){ float e = .985 + .42*smoothstep(-.4, -5.6, vL.x)*step(vL.x, -.4); a = mix(vec3(.70, .71, .71), vec3(.012, .15, .40), smoothstep(-.004, .004, .60 + .0*vL.x + 2.2*smoothstep(-2.6, -5.9, vL.x) - vL.y)); a = mix(a, vec3(.10, .42, .62), smoothstep(.0, .006, vL.y - (.60 + 2.2*smoothstep(-2.6, -5.9, vL.x)))*smoothstep(.006, .0, vL.y - (.66 + 2.2*smoothstep(-2.35, -5.7, vL.x)))); }
    if (abs(vO.z) > .35 && k == 1 && liv > 0 && liv < 8 && liv != 3){ vec2 q = vec2(vO.z > 0. ? vL.x : -vL.x, vL.y); 
      if (liv == 2){ float b = smoothstep(.0, .006, q.y - (.60 + .0*q.x))*smoothstep(.0, .006, .80 - q.y); a = mix(a, vec3(.012, .045, .24), b); b = smoothstep(0., .006, q.y - .55)*smoothstep(0., .006, .585 - q.y); a = mix(a, vec3(.45, .012, .015), b); }
      if (liv >= 2){ vec4 rc = liv == 2 ? vec4(-.05, .70, 1.05, .15) : vec4(-1.35, 1.35, 2.0, .42); vec2 t = (q - rc.xy)/rc.zw + .5; if (all(greaterThan(t, vec2(0.))) && all(lessThan(t, vec2(1.)))){ float row = float(liv - 2); vec4 tx = texture(uTxt, vec2(t.x*.5 + .5*mod(row, 2.), .65 + (floor(row/2.) + 1. - t.y)*.0875), -.5); a = mix(a, tx.rgb, tx.a); } } }
    float base = 1. - met*.75; vec3 dn = n; float fl = 0.; if (met > .2 && near > 0.){ vec3 g = floor(vL*900.); vec3 j = vec3(hash1(dot(g, vec3(1., 57., 113.))), hash1(dot(g, vec3(7., 31., 17.))), hash1(dot(g, vec3(41., 3., 91.)))) - .5; dn = normalize(n + j*.55); fl = near*met; }
    vec3 pc = mix(a, mud, grime); c = diffuse(pc*mix(1., base, 1. - grime), n, sh, ao); 
    vec3 tint = mix(vec3(.04), a, met); float mr = ggx(nh, .34)*nl*.25; c += met*(1. - grime)*tint*(uSunCol*sh*mr*3. + around(normalize(r + n*.35), .55)*so*.75); c += fl*tint*uSunCol*sh*pow(max(dot(dn, h), 0.), 160.)*2.6*(1. - grime);
    vec3 rn = r; { vec2 w = nz3(3.1).rg - .5; rn = normalize(r + vec3(w.x, w.y, -w.x)*.012); }             // the slight wave of sprayed lacquer
    float F = fres(.045, nv)*(1. - grime*.85); c = c*(1. - F) + around(rn, .03 + grime*.3)*F*so; c += uSunCol*sh*nl*min(ggx(nh, .045 + grime*.25)*F*.6, 9.)*(1. - grime);
  } else if (k == 3){                                           // rubber
    float rr = length(vH.xy), R = uWh.w; a = vec3(.017); float up = smoothstep(R*.972, R*.985, rr); float ang = atan(vH.y, vH.x)*R; float grv = 0.; float z = vH.z/uDim.w; for (int i = 0; i < 4; i++) grv = max(grv, smoothstep(.032, .018, abs(z - (float(i) - 1.5)*.21))); float sip = smoothstep(.10, .05, abs(fract(ang*26. + sign(z)*abs(z)*2.2) - .5))*step(.42, abs(z)); a *= 1. - up*near*.75*max(grv, sip*.8);
    float ring = (1. - up)*near; a *= 1. + ring*(.5*smoothstep(.0015, .0005, abs(rr - R*.90)) + .35*step(.5, fract(atan(vH.y, vH.x)*9.5))*step(.52, hash1(floor(atan(vH.y, vH.x)*62.)))*smoothstep(.008, .006, abs(rr - R*.835)));
    a = mix(a, mud*.62, .22 + .35*vE.z*(.6 + .8*(nf - .3)) + .10*up); c = diffuse(a, n, sh, ao); c += around(r, .7)*fres(.035, nv)*.35*so + uSunCol*sh*nl*ggx(nh, .55)*.02;
  } else if (k == 4 || k == 14 || k == 15){                     // chrome, mirror glass, alloy
    float ro = k == 15 ? .30 : k == 14 ? .0 : .06; if (k == 15) grime = clamp(grime*.7 + vE.z*.18*nf, 0., .7); else grime *= .6; vec3 f0 = k == 14 ? vec3(.86, .88, .9) : a; vec3 F = f0 + (1. - f0)*pow(1. - nv, 5.); c = around(r, ro)*F*so + diffuse(a*.25, n, sh, ao); c += uSunCol*sh*nl*F*min(ggx(nh, max(ro, .06))*.3, 8.); c = mix(c, diffuse(mud, n, sh, ao), grime);
  } else if (k == 6 || k == 9){                                 // lamp bowls behind their glass
    vec3 rr = normalize(r + .35*vec3(sin(vL.y*160.), sin(vL.z*140.), sin(vL.y*90. + vL.z*70.))*near); c = around(rr, .15)*.75*so + diffuse(vec3(.35), n, sh, ao); if (k == 6) em = vec3(1., .95, .84)*vE.w*(.35 + 6.*uNight)*(.35 + .65*pow(max(dot(n, v), 0.), 1.5));
  } else if (k == 7 || k == 8){                                 // red and amber lenses, moulded inside
    vec2 q = abs(vO.z) > .7 ? vL.xy : vL.zy; vec2 g = abs(fract(q*vec2(70., 95.)) - .5); float fac = mix(1., .80 + .30*smoothstep(.1, .5, max(g.x, g.y)), near); a = (k == 7 ? vec3(.16, .0035, .005) : vec3(.42, .10, .008))*fac; c = diffuse(a, n, sh, ao) + a*.10*uAmb; float F = fres(.05, nv); c = c*(1. - F) + around(r, .02)*F*so + uSunCol*sh*nl*min(ggx(nh, .06)*F*.5, 6.);
    if (k == 7) em = vec3(1., .035, .02)*fac*(vE.w*uNight*.55 + vD.z*(1.1 - .3*uNight)); else { float side = vL.z > 0. ? 1. : -1.; float on = abs(vD.w) > 1.5 || vD.w*side > .5 ? step(.5, fract(uTime*1.45 + vE.x)) : 0.; em = vec3(1., .42, .04)*on*2.4; }
  } else if (k == 13){                                          // number plate
    vec2 u = vC.rg; bool rear = vC.b > .5; float id = vE.y; vec2 t = vec2((mod(id, 8.) + u.x)/8., (floor(id/8.) + 1. - u.y)*54./1024.); a = texture(uTxt, t, -.4).rgb; a = mix(a, mud, grime*.45); c = diffuse(a, n, sh, max(ao, .5)) + around(r, .25)*fres(.04, nv)*.5*so; if (rear) em = a*vE.w*uNight*.35;
  } else if (k == 17){ vec2 u = vC.rg; vec4 tx = texture(uTxt, vec2(.5 + u.x*.5*(vC.b > .5 ? 1. : .9), .9125 + (1. - u.y)*.0875)); a = vec3(.012); c = diffuse(a, n, sh, ao) + around(r, .02)*fres(.04, nv); em = vec3(1., .55, .10)*tx.a*1.6;
  } else if (k == 19){ vec2 t = vec2(vL.z*sign(vO.x)/-.46 + .5, 1. - (vL.y - (uDim.y - .16))/.15); a = vec3(.72); vec4 tx = texture(uTxt, vec2(.5 + clamp(t.x, 0., 1.)*.5, .65 + clamp(t.y, .02, .98)*.0875)); a = mix(a, tx.rgb, tx.a*step(.5, abs(vO.x))); c = diffuse(a, n, sh, ao) + around(r, .1)*fres(.04, nv); em = a*vec3(.5, 1., .55)*(.15 + .8*uNight);
  } else if (k == 18){ a = vec3(.01, .06, .5); float F = fres(.05, nv); c = diffuse(a, n, sh, 1.) + around(r, .02)*F; float f = fract(uTime*1.6 + vE.x); em = vec3(.05, .22, 1.)*3.*(vL.z > 0. ? step(f, .12) + step(abs(f - .24), .05) : step(abs(f - .56), .06) + step(abs(f - .74), .05))*max(vD.w > 2.5 ? 1. : 0., 0.);
  } else if (k == 21){ vec2 g = vL.zy*vec2(1., 1.)/vec2(.030, .017); g.x += .5*mod(floor(g.y), 2.); vec2 e = abs(fract(g) - .5); float bar = smoothstep(.34, .40, max(e.x*.9 + e.y*.35, e.y)); bar = mix(.45, bar, near); a = mix(vec3(.002), vec3(.018), bar); c = diffuse(a, n, sh, ao) + around(r, .35)*fres(.04, nv)*bar*.7*so;
  } else {                                                      // plastics, cloth, cabin, skin
    float ro = k == 5 ? .38 : k == 12 || k == 22 ? 1. : .6, sc = k == 5 ? .75 : k == 11 ? .22 : k == 16 ? .30 : .10; if (k == 16) a = mix(a, vec3(dot(a, vec3(.4, .4, .2))), .30)*.72; if (k == 5){ a *= 1. + near*.35*(nz3(9.).a - .5); a = mix(a, mud, grime*.75); } if (k == 22){ float w = fract(vE.x*13.7); a = w < .22 ? vec3(.022, .024, .03) : w < .4 ? vec3(.05, .07, .11) : w < .55 ? vec3(.16, .15, .13) : w < .68 ? vec3(.30, .02, .02) : w < .82 ? vec3(.40, .39, .36) : vec3(.05, .075, .05); } if (k == 12 || k == 22){ a *= .82 + .36*texture(uNoise, vL.xz*6. + vL.y*5.).a*near + .18*(1. - near); } c = diffuse(a, n, sh, ao); c += around(r, ro)*fres(.04, nv)*sc*so + uSunCol*sh*nl*ggx(nh, ro)*.03*sc;
  }
  if (sp > 0.){ vec3 w = mix(vec3(.80, .80, .74), vec3(.30, .30, .20), max(mid*step(s2, s1), mid2*step(s1, s2))*.75); w *= .9 + .2*nf; vec3 q = diffuse(w, n, sh, ao) + around(r, .3)*fres(.04, nv)*.5; c = mix(c, q, sp); em *= 1. - sp; }
  o = vec4(haze(c + em, vW), 1.); }`;
// window and lamp glass, laid over the cabin: colour already multiplied by its cover
const FG = LIB + /* glsl */`uniform float uTint;
void main(){ vec3 n = normalize(vN), v = normalize(uEye - vW); if (dot(n, v) < 0.) n = -n; float nv = max(dot(n, v), .001), sh = shadow(vW, n); vec3 r = reflect(-v, n), h = normalize(v + uSun); float nh = max(dot(n, h), 0.), so = clamp(vC.a*1.4, .1, 1.); float mid, m2, s1 = splat(vS1, n, mid), s2 = splat(vS2, n, m2), sp = max(s1, s2);
  bool win = vK == 2; float F = fres(win ? .075 : .06, nv), dust = win ? vE.z*(.012 + .03*smoothstep(.3, .8, nz3(.6).r)) : .02; vec3 c = around(r, .01)*F*so + uSunCol*sh*min(ggx(nh, .04)*F*.5, 10.)*step(0., dot(n, uSun)); float tint = win ? (vL.x < uDim.z ? max(uTint, .52) : uTint) : .06; float a = 1. - (1. - tint)*(1. - F);
  c += vec3(.012, .016, .015)*tint*(uAmb + uSunCol*.2*sh); c += diffuse(vec3(.42, .39, .34), n, sh, so)*dust; a = mix(a, 1., dust); if (!win && vL.x > 0.) c += vec3(1., .92, .78)*vE.w*uNight*(.25 + 2.6*pow(nv, 3.)); if (sp > 0.){ c = mix(c, diffuse(vec3(.78, .78, .72)*mix(1., .5, max(mid, m2)*.6), n, sh, 1.), sp); a = mix(a, 1., sp); } o = vec4(c, a); }`;

/** Number plates in the French pattern with made-up numbers (96 of them), and lettering for vans, taxis and the police. */
function lettering() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 1024; const x = c.getContext('2d'); let s = 9341; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, L = 'ABCDEFGHJKLMNPQRSTVWXYZ', l = () => L[rnd() * L.length | 0];
  const D = ['13', '13', '13', '13', '83', '84', '13', '30', '69', '13', '06', '75']; for (let i = 0; i < 96; i++) { const X = i % 8 * 256, Y = (i / 8 | 0) * 54; x.fillStyle = '#d9d9d4'; x.fillRect(X, Y, 256, 54); x.fillStyle = '#f3f3ef'; x.beginPath(); x.roundRect(X + 2, Y + 2, 252, 50, 6); x.fill(); x.fillStyle = '#123a9c'; x.fillRect(X + 4, Y + 3, 23, 48); x.fillRect(X + 229, Y + 3, 23, 48);
    x.fillStyle = '#f2cf2a'; for (let k = 0; k < 12; k++) x.fillRect(X + 14.5 + Math.cos(k * .5236) * 7, Y + 14.5 + Math.sin(k * .5236) * 7, 2, 2); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 17px Arial'; x.fillText('F', X + 15.5, Y + 40); x.font = 'bold 15px Arial'; x.fillText(D[rnd() * D.length | 0], X + 240.5, Y + 40); x.fillStyle = '#e8b52c'; x.fillRect(X + 234, Y + 9, 13, 14); x.fillStyle = '#c22'; for (let k = 0; k < 3; k++) x.fillRect(X + 235.5 + k * 4, Y + 9, 2, 14);
    x.fillStyle = '#131313'; x.font = 'bold 43px "DIN Alternate","Arial Narrow",Arial'; const t = `${l()}${l()}-${100 + rnd() * 900 | 0}-${l()}${l()}`; const w = x.measureText(t).width, k = Math.min(1, 192 / w); x.save(); x.translate(X + 128, Y + 29); x.scale(k, 1); x.fillText(t, 0, 0); x.restore(); }
  // rows of lettering: 1024 x 90 each, two columns, from y = 666
  const T = [['POLICE', '#ffffff', 'bold 84px Arial', ''], ['TAXI', '#1a1a1a', 'bold 66px Arial', ''], ['Boulangerie du Panier', '#7a3d18', 'italic bold 62px Georgia', 'pains au levain · navettes'], ['Primeurs Estelle', '#1f6b34', 'bold 66px "Trebuchet MS",Arial', 'fruits et légumes · Marseille'], ['PLOMBERIE PHOCÉA', '#0c4f8f', 'bold 62px Arial', 'dépannage 7j/7'], ['Marée du Vallon', '#0d5c74', 'italic bold 66px Georgia', 'poissons · coquillages']]; T.forEach(([t, col, f, sub], i) => { const X = i % 2 * 1024, Y = 665.6 + (i >> 1) * 89.6; x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = f; x.fillText(t, X + 512, Y + (sub ? 34 : 46), 980); if (sub) { x.font = '30px Arial'; x.fillText(sub, X + 512, Y + 74, 900); } });
  x.fillStyle = '#fff'; x.font = 'bold 76px "DIN Alternate","Arial Narrow",Arial'; x.fillText('60  VIEUX-PORT', 1536, 934.4 + 46, 1000); x.fillStyle = '#fff'; x.font = 'bold 76px Arial';
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
/** Loads public/vehicles/fleet.bin. Each kind has its size, wheels and three geometries, solid parts and glass apart. */
export async function loadFleet(url = './vehicles/fleet.bin') {
  const f = await load(url), S = f.sec, txt = { value: lettering() }, kinds = {};
  for (const c of f.cars) { const w = c.wheel || { xF: 9, xR: -9, y: .3, yR: .3, r: .3, zF: 0, zR: 0, w: .2 }, u = { uQ: { value: c.q }, uWh: { value: new THREE.Vector4(w.xF, w.xR, w.y, w.r) }, uWz: { value: new THREE.Vector4(w.zF, w.zR, w.yR, 0) }, uTxt: txt, uDim: { value: new THREE.Vector4(c.len, c.hei, c.seat ? c.seat[0] - .35 : -99, w.w) }, uTint: { value: c.name === 'hatch' ? .93 : .26 } };
    c.mat = makeMaterial({ moving: 'vE.w > .5', vs: VS, fs: FS, uniforms: u, side: THREE.DoubleSide }); c.glass = makeMaterial({ vs: VS, fs: FG, uniforms: u, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
    c.parts = c.lod.map(l => { const a = { aP: new THREE.BufferAttribute(S.pos.subarray(l.v0 * 4, (l.v0 + l.n) * 4), 4), aN: new THREE.BufferAttribute(S.nor.subarray(l.v0 * 4, (l.v0 + l.n) * 4), 4, true), aC: new THREE.BufferAttribute(S.col.subarray(l.v0 * 4, (l.v0 + l.n) * 4), 4, true) }; const ix = (o, n) => new THREE.BufferAttribute(S.idx.subarray(o, o + n), 1); return { a, solid: ix(l.i0, l.solid), clear: l.clear ? ix(l.i0 + l.solid, l.clear) : null }; });
    /** Height of the body above the road at a point of the car, 0 beside it. */
    c.topAt = (x, z) => { const i = Math.floor((x / c.len + .5) * 24), j = Math.floor((z / c.wid + .5) * 9); return i < 0 || j < 0 || i > 23 || j > 8 ? 0 : c.top[i * 9 + j]; }; kinds[c.name] = c; }
  return kinds;
}
/** The drawn copies of one kind at one level of detail. */
export class Batch {
  constructor(scene, shadows, kind, lod, cap, cast) {
    this.cap = cap; this.rows = new Float32Array(cap * ROW); this.n = 0; const b = this.buf = new THREE.InstancedInterleavedBuffer(this.rows, ROW, 1); b.setUsage(THREE.DynamicDrawUsage); this.m = [];
    const p = kind.parts[lod]; for (const [ix, mat] of [[p.solid, kind.mat], [p.clear, kind.glass]]) { if (!ix || (cast && mat === kind.glass)) continue; const g = new THREE.InstancedBufferGeometry(); for (const k in p.a) g.setAttribute(k, p.a[k]); g.setIndex(ix); 'ABCDEFG'.split('').forEach((c, i) => g.setAttribute('i' + c, new THREE.InterleavedBufferAttribute(b, 4, i * 4))); g.instanceCount = 0;
      const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; if (mat === kind.glass) m.renderOrder = 5; if (cast) { shadows.add(m); m.layers.set(1); } scene.add(m); this.m.push(m); }
  }
  add(r) { if (this.n < this.cap) this.rows.set(r, this.n++ * ROW); }
  done() { for (const m of this.m) { m.geometry.instanceCount = this.n; m.visible = this.n > 0; } if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * ROW); this.buf.needsUpdate = true; } this.count = this.n; this.n = 0; }
}
