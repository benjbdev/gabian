// The walls and roofs of Marseille. Window positions here must match layout() below, which places the real shutters and balconies up close.
import * as THREE from 'three';
import { makeMaterial } from './shading.js';

const fr = x => x - Math.floor(x);
export const h1 = n => fr(Math.sin(n * 12.9898) * 43758.5453);
export const WALLS = ['e4d8c0', 'dcc094', 'e0c3aa', 'ebe4d6', 'd2c7b0', 'd6ab8c', 'e6d6ae', 'dcd1c0', 'cbbd9f', 'e5cdb6', 'efe9dc', 'cfa67c'];
export const SHUT = ['6f8794', '5f7560', '8a7a66', 'dcd8cc', '7d5a43', '94a9ae', '4c6272', 'a7a08f'];
const glslCols = (n, a) => `const vec3 ${n}[${a.length}] = vec3[](${a.map(h => { const c = new THREE.Color('#' + h); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; }).join(',')});`;
const BAY = [2.45, 3.2, 3.0, 3.0, 6, 9, 4.2], GFH = [3.9, 2.9, 3.1, 3.8, 4, 9, 5.5], FLR = [3.05, 2.9, 2.85, 3.3, 4, 9, 6];
export function layout(st, L, H) {
  let gf = GFH[st]; if (st === 0 && H < 6.6) gf = 3; const n = Math.max(1, Math.floor((L - .5) / BAY[st] + .5)), nf = Math.max(0, Math.floor((H - .45 - gf) / FLR[st] + .5)), fh = nf ? (H - .45 - gf) / nf : 0;
  return { gf, n, cw: L / n, nf, fh };
}
/** A steady chance for each window, the same here and in the shader: small numbers only, so that both round alike. */
export const hw = (c, f, a, b) => fr(fr(c * .618034 + f * .414214 + a * .137 + b * .0719) * 17.31);
export const shopFront = (s1, L, H, fl, st) => fl === 2 && (st === 0 || st === 2) && L > 3 && H > 5 && h1(s1 * 1.7 + 3) < (st === 0 ? .5 : .25);

const VS = /* glsl */`
in vec4 aN; in vec2 aW; in vec4 aI; in vec2 aD;
out vec3 vW; out vec3 vN; out vec2 vUV; flat out vec4 vI; flat out vec2 vD;
void main(){ vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; vN = aN.xyz/127.; vUV = aW; vI = aI; vD = aD*.01; gl_Position = projectionMatrix*viewMatrix*w; }`;

/** A shop behind glass: q the place on the pane, s its size, v the way the eye looks (right, up, in). Shelves, a counter, posters, lamps in the ceiling. */
export const ROOM = /* glsl */`
vec3 room(vec2 q, vec2 s, vec3 v, float id, float lamp){
  vec3 b = vec3(s, 3.2 + 2.4*hash1(id)), p = vec3(q, 0.), t = abs((mix(vec3(0.), b, step(0., v)) - p)/(abs(v) + 1e-4)); float k = min(t.x, min(t.y, t.z)); vec3 h = p + v*k, c; float dep = clamp(h.z/b.z, 0., 1.), f = fwidth(q.x) + .004;
  vec3 wc = mix(vec3(.46, .37, .26), vec3(.40, .41, .38), hash1(id + 2.)); wc = mix(wc, vec3(.30, .12, .08), step(.8, hash1(id + 5.)));
  if (k == t.y) c = v.y > 0. ? vec3(.46, .43, .38) : vec3(.22, .16, .11)*(.7 + .5*step(.5, fract(h.x*1.7)));
  else {
    vec2 u = k == t.z ? h.xy : h.zy; float pan = floor(u.x/1.3), hp = hash2(vec2(pan, id)), gw = .10 + .30*hash1(id + 9.)*hash1(id + 13.), gh = .34 + .22*hash1(id + 15.), sh = floor(u.y/gh), cl = floor(u.x/gw); c = wc*(.85 + .2*texture(uNoise, u*.3 + id).r);
    vec3 bx = .5 + .5*cos(6.28*(hash2(vec2(cl, sh) + id) + vec3(0., .2, .45))); bx = mix(vec3(dot(bx, vec3(.33))), bx, .35)*.42; float in2 = step(.35, u.y)*step(u.y, 2.1)*step(.05, fract(u.x/1.3))*step(fract(u.x/1.3), .95);
    if (hp > .45) c = mix(c, mix(vec3(.12, .075, .045), bx, step(fract(u.y/gh), .30 + .5*hash2(vec2(cl, sh + id)))*step(.12, fract(u.x/gw))*smoothstep(.13, .03, f)), in2);
    else { vec2 w = vec2(fract(u.x/1.3)*1.3 - .65, u.y - 1.55); float po = step(abs(w.x), .30)*step(abs(w.y), .42); vec3 pc = mix(vec3(.62, .57, .47), vec3(.25, .33, .36), hash2(vec2(pan, id + 3.))); vec3 pk = mix(vec3(.36, .14, .08), vec3(.12, .20, .26), hash2(vec2(pan, id + 6.))); pc = mix(pc, pk, step(-.08, w.y)*step(abs(w.x), .25)*step(w.y, .36)); pc *= 1. - .55*step(abs(w.x), .2)*step(w.y, -.14)*step(-.36, w.y)*step(.5, fract(w.y/.07)); c = mix(c, pc, po); }
  }
  // a counter or a table of goods between the glass and the back wall
  float z = b.z*(.35 + .25*hash1(id + 11.)), kz = z/max(v.z, 1e-3); vec3 g = p + v*kz; if (kz < k && g.y < .95 + .12*step(.4, hash2(vec2(floor(g.x/.35), id))) && g.x > s.x*.18 && g.x < s.x*.82){ c = g.y > .92 ? vec3(.40, .30, .20)*(.6 + .8*hash2(vec2(floor(g.x/.35), id + 1.))) : vec3(.20, .13, .08)*(.85 + .3*step(.06, fract(g.x/.6))); h = g; dep = g.z/b.z; }
  vec2 lp = fract(vec2(h.x, h.z)/1.4) - .5; float bulb = k == t.y && v.y > 0. ? smoothstep(.09, .06, length(lp)) : 0., pool = .55 + .75*exp(-7.*dot(lp, lp)), day = .10 + .5*exp(-dep*3.5);
  return c*(day*(uAmb*.45 + uSunCol*.05) + vec3(1., .70, .40)*(.07 + .15*lamp)*(.35 + .8*h.y/b.y)*pool*(.5 + .8*hash1(id + 7.))) + bulb*vec3(1., .76, .46)*(.7 + .8*lamp);
}`;
const SIGN = ['20402f', '1d2a44', '1c1c1c', 'cfc3a6', '5e1a1c', '4a4d50', '2f5a5c', '4b2f1c', 'b98a2e', 'e2ddd0'];
const FS = /* glsl */`
in vec3 vW; in vec3 vN; in vec2 vUV; flat in vec4 vI; flat in vec2 vD; out vec4 o;
uniform sampler2D uOrtho, uDet, uTiles, uTilesN; uniform vec4 uOM; uniform vec2 uLean;
${glslCols('WALLS', WALLS)} ${glslCols('SHUT', SHUT)} ${glslCols('SIGN', SIGN)} ${ROOM}
const float BAY[7] = float[](${BAY.map(v => v.toFixed(2))}); const float GFH[7] = float[](${GFH.map(v => v.toFixed(2))}); const float FLR[7] = float[](${FLR.map(v => v.toFixed(2))});
float cov(float x, float a, float b, float p){ return clamp((min(x+p*.5, b) - max(x-p*.5, a))/p, 0., 1.); }
float rect(vec2 q, vec2 a, vec2 b, vec2 p){ return cov(q.x, a.x, b.x, p.x)*cov(q.y, a.y, b.y, p.y); }
float inr(vec2 q, vec2 a, vec2 b){ vec2 s = step(a, q)*step(q, b); return s.x*s.y; }
void main(){
  vec3 n = normalize(vN); vec3 toEye = uEye - vW; float dist = length(toEye); vec3 v = toEye/dist;
  float s1 = vI.y, s2 = vI.z; int st = int(vI.x + .5), fl = int(vI.w + .5); if (st == 2 && all(lessThan(abs(vW.xz - vec2(230., -640.)), vec2(560., 380.)))) st = 0;   // round the old port the unphotographed blocks are the older kind
  if (fl == 3){                                                             // ---- roof: its own photograph, plus canal tiles when close
    vec2 g = vW.xz + vec2(vUV.y*uLean.x, -vUV.y*uLean.y); vec2 uv = (g - uOM.xy)*uOM.zw;
    vec3 c = texture(uOrtho, uv).rgb; vec3 a = c*1.15 + .01; a = mix(a, a*a/(a + .12)*1.25, .5); float px = fwidth(vW.x) + fwidth(vW.z);
    float red = clamp((c.r - c.b)*9. - .25, 0., 1.), slope = 1. - n.y; float near = smoothstep(.16, .03, px);
    a = mix(a, a*vec3(1.12, .98, .90), red);
    if (near > 0.){
      if (red > .2){
        vec2 dn = slope > .004 ? normalize(n.xz) : vec2(1., 0.); float ac = dot(vW.xz, vec2(-dn.y, dn.x)), al = dot(vW.xz, dn);
        vec2 tv = vec2(ac, al)/3.6; vec3 tx = texture(uTiles, tv).rgb, tn = texture(uTilesN, tv).xyz*2. - 1.; float big = texture(uNoise, vW.xz*.05).r;   // Poly Haven's clay tiles, tinted by the roof's own photograph
        vec3 tile = mix(textureLod(uOrtho, uv, 2.).rgb*1.2, vec3(.42, .21, .125), .5)*mix(vec3(1.), tx/vec3(.316, .085, .03), vec3(.75, .5, .35))*(.75 + .4*big);
        a = mix(a, clamp(tile, 0., .75), near*.9*red); n = normalize(n + (vec3(-dn.y, 0., dn.x)*tn.x + vec3(dn.x, 0., dn.y)*tn.y)*near*red*1.1);
      } else a *= mix(1., .8 + .4*texture(uNoise, vW.xz*.35).g*texture(uNoise, vW.xz*1.7).a*1.6, near*.6);
    }
    float sh = shadow(vW, normalize(vN)); o = vec4(haze(lit(a, n, vW, sh, 1., 0.), vW), 1.); return;
  }
  // ---- wall
  float L = max(vD.x, .1), H = vD.y; vec3 n0 = n; vec2 q = vUV; vec2 p = max(fwidth(vUV), vec2(.003)); float pm = max(p.x, p.y);
  vec3 T = vec3(n.z, 0., -n.x); vec3 S = vec3(dot(uSun, T), uSun.y, dot(uSun, n)); vec3 E = vec3(dot(v, T), v.y, max(dot(v, n), .08));
  vec2 so = S.z > .02 ? clamp(S.xy/S.z, vec2(-6.), vec2(6.)) : vec2(0.);
  vec3 wall = WALLS[int(mod(s1*7. + s2, 12.))]; float gloss = 0., ao = 1., sun = 1.; vec3 em = vec3(0.);
  float big = texture(uNoise, vec2(q.x*.03 + s1*.13, q.y*.03 + s2*.07)).r, fine = texture(uNoise, q*.45 + s1).g, streak = texture(uNoise, vec2(q.x*.33 + s2, q.y*.018)).g;
  if (st == 2) wall = mix(vec3(.60, .56, .50), wall, .35); if (st == 3) wall = mix(vec3(.52, .50, .47), wall, .25); if (st == 6) wall = vec3(.60, .52, .40);
  if (st == 4) wall = mix(vec3(.55, .57, .58), WALLS[int(mod(s1, 12.))], step(150., s2)*.7); if (st == 5) wall *= .85;
  if (fl == 1) wall = mix(wall, vec3(.52, .46, .38), .45);
  vec3 a = wall*(.80 + .32*big)*(.90 + .18*fine); a *= 1. - .22*smoothstep(.45, .9, streak)*smoothstep(H, H*.3, q.y + 2.);
  a *= mix(.72, 1., smoothstep(-.2, 1.6, q.y + fine));
  { vec3 d = texture(uDet, q/1.6 + s1*.37).xyz - .5, d2 = texture(uDet, q.yx/.43).xyz - .5; float k = smoothstep(.025, .004, pm); a *= 1. + (d.z*.5 + d2.z*.3)*k; n = normalize(n + (d.x*1.2 + d2.x*.7)*k*T + vec3(0., (d.y*1.2 + d2.y*.7)*k, 0.)); }
  if (fl == 1){ float nr = smoothstep(.12, .03, pm); a *= 1. - nr*.05*step(.62, texture(uNoise, q*.9).b); a *= .93 + .14*texture(uNoise, vec2(q.x*.21 + s1, q.y*.06)).r; }
  bool face = fl != 1 && q.y < H && L > 1.7 && st != 5;
  if (st == 4){ a *= 1. - .22*(.5 + .5*sin(q.x*18.))*smoothstep(.15, .04, p.x); }
  if (face){
    float gf = GFH[st]; if (st == 0 && H < 6.6) gf = 3.;
    float nb = max(1., floor((L - .5)/BAY[st] + .5)), cw = L/nb, nf = max(0., floor((H - .45 - gf)/FLR[st] + .5)), fh = nf > 0. ? (H - .45 - gf)/nf : 9.;
    float cx = floor(q.x/cw), lx = q.x - cx*cw; bool ground_ = q.y < gf || nf < 1.; float f = ground_ ? -1. : min(floor((q.y - gf)/fh), nf - 1.), ly = ground_ ? q.y : q.y - gf - f*fh;
    float hc = fract(fract(cx*.618034 + f*.414214 + s1*.137 + s2*.0719)*17.31), hd = hash2(vec2(cx*5. + s2, f*3. + s1 + 9.)); vec2 l = vec2(lx, ly);
    bool shop = fl == 2 && (st == 0 || st == 2) && L > 3. && H > 5. && hash1(s1*1.7 + 3.) < (st == 0 ? .5 : .25);
    vec3 shc = SHUT[int(mod(s2 + s1*3., 8.))];
    vec2 wa = vec2(0.), wb = vec2(0.); float shutw = 0., depth = .2; int kind = 0;       // kind 1: window, 2: shop, 3: loggia, 4: curtain wall, 5: door
    if (st == 0 || st == 1 || st == 6){
      float w = st == 6 ? 1.5 : st == 1 ? 1.15 : (f == nf - 1. && nf > 2. ? .92 : 1.04), h = st == 6 ? 3.4 : st == 1 ? 1.35 : min(f == nf - 1. && nf > 2. ? 1.45 : 2.15, fh*.72), y0 = st == 6 ? 1.2 : st == 1 ? .9 : (f == nf - 1. && nf > 2. ? .85 : .40);
      if (ground_){ if (shop){ kind = 2; wa = vec2(.22, .45); wb = vec2(cw - .22, min(gf - .95, 3.)); depth = .35; }
        else if (cx == floor(hash1(s2 + 1.7)*nb) && fl == 2){ kind = 5; w = 1.25; wa = vec2(cw*.5 - w*.5, -.3); wb = vec2(cw*.5 + w*.5, min(gf - .6, 2.75)); depth = .28; }
        else if (st != 6 && H > 2.6){ kind = 1; h = min(1.6, gf - 1.5); wa = vec2(cw*.5 - w*.5, 1.05); wb = wa + vec2(w, h); shutw = st == 1 ? min(w*.5, (cw - w)*.5 - .06) : 0.; } }
      else { kind = 1; wa = vec2(cw*.5 - w*.5, y0); wb = wa + vec2(w, h); shutw = st == 6 ? 0. : min(w*.5, (cw - w)*.5 - .06); }
    } else if (st == 2){
      if (ground_){ kind = shop ? 2 : (hc < .4 ? 1 : 0); wa = vec2(.25, shop ? .3 : 1.); wb = vec2(cw - .25, gf - .7); depth = .3; }
      else if (s1 < 150.){ kind = 3; float g = step(1.5, mod(cx, 3.)); if (hash1(s2) < .5) g = 0.; wa = g > .5 ? vec2(cw*.5 - .75, .95) : vec2(cx == 0. ? .18 : -.01, 1.02); wb = g > .5 ? vec2(cw*.5 + .75, 2.3) : vec2(cx == nb - 1. ? cw - .18 : cw + .01, fh - .16); depth = g > .5 ? .18 : 1.25; if (g > .5) kind = 1; }
      else { kind = 1; wa = vec2(cw*.5 - .8, .95); wb = vec2(cw*.5 + .8, 2.3); depth = .16; }
    } else if (st == 3){ kind = 4; wa = vec2(.05, ground_ ? .2 : .85); wb = vec2(cw - .05, (ground_ ? gf : fh) - .12); depth = .08; }
    else if (st == 4){ if (!ground_ && f == nf - 1. && hash1(s1) < .5){ kind = 4; wa = vec2(.3, .8); wb = vec2(cw - .3, min(fh - .5, 2.4)); } else if (ground_ && hc < .22){ kind = 5; wa = vec2(1., -.3); wb = vec2(cw - 1., 3.6); } }
    // trim: string courses, surrounds, the cornice
    if (st == 0){
      float line = cov(q.y, gf - .22, gf - .04, p.y)*(H > 6.6 ? 1. : 0.); a = mix(a, a*1.16 + .02, line); a *= 1. - .35*cov(q.y + so.y*0., gf - .30, gf - .22, p.y)*step(.01, S.z);
      float base = 1. - smoothstep(gf - .25, gf - .2, q.y); if (H > 9.) a = mix(a, mix(a, vec3(.55, .48, .37)*(.8 + .3*fine), .55)*(1. - .16*smoothstep(.06, .02, pm)*(1. - smoothstep(.0, .05, abs(fract(q.y/.55) - .5)*2. - .0))), base);
    }
    if (st <= 1){ float c0 = cov(q.y, H - .34, H + .5, p.y); a = mix(a, wall*1.05, c0); a *= 1. - .42*cov(q.y, H - .34 - .45*clamp(so.y, .0, 1.6), H - .34, p.y)*step(.02, S.z); }
    if (kind > 0){
      float hole = rect(l, wa, wb, p), dim = min(wb.x - wa.x, wb.y - wa.y);
      if (kind == 1 && st != 2){ float sur = rect(l, wa - vec2(.14, .10), wb + vec2(.14, .16), p) - hole; a = mix(a, wall*1.12 + .02, clamp(sur, 0., 1.)*.7); float sill = rect(l, vec2(wa.x - .16, wa.y - .13), vec2(wb.x + .16, wa.y), p); a = mix(a, vec3(.62, .57, .48), sill*.8); a *= 1. - .45*rect(l, vec2(wa.x - .16, wa.y - .13 - .12*clamp(so.y, 0., 2.)), vec2(wb.x + .16, wa.y - .13), p)*step(.02, S.z); }
      // shutters folded back against the wall
      float closed = 0., openS = 0.;
      if (shutw > .2 && kind == 1){ closed = step(hc, .22); openS = (1. - closed)*step(hc, .93);
        float sl = rect(l, vec2(wa.x - shutw - .02, wa.y - .03), vec2(wa.x - .02, wb.y + .03), p), sr = rect(l, vec2(wb.x + .02, wa.y - .03), vec2(wb.x + shutw + .02, wb.y + .03), p), s = (sl + sr)*openS;
        vec2 l2 = l - so*.05*vec2(-1., -1.); float dr = (rect(l2, vec2(wa.x - shutw, wa.y - .03), vec2(wa.x, wb.y + .03), p) + rect(l2, vec2(wb.x, wa.y - .03), vec2(wb.x + shutw, wb.y + .03), p))*openS;
        a *= 1. - .55*clamp(dr - s, 0., 1.)*step(.02, S.z);
        float lou = mix(1., .62 + .5*fract(l.y/.075), smoothstep(.05, .015, p.y)); float frame = 1.; a = mix(a, shc*lou*(.85 + .2*fine)*frame, clamp(s, 0., 1.)); }
      if (hole > 0.){
        vec2 li = l - E.xy/E.z*depth; float in_ = pm > .25 ? 1. : inr(li, wa, wb); vec2 ls = l + 0.*so; 
        vec2 hit = li + so*depth; float lit_ = S.z > .02 ? inr(hit, wa, wb) : 0.; lit_ = mix(lit_, .55, smoothstep(.12, .4, pm));
        vec3 c; float g2 = 0.; vec3 e2 = vec3(0.);
        vec3 r = reflect(-v, n); vec3 refl = envSpec(r, .08, vW); float fres = .05 + .75*pow(1. - E.z, 4.);
        float on = step(hash2(vec2(hd*91., floor(uTime/47. + hc*9.))), .20)*smoothstep(.25, 1., uNight); vec3 warm = mix(vec3(1., .52, .20), vec3(1., .74, .46), hd);
        vec2 w01 = (li - wa)/(wb - wa); vec2 pf = p*1.0;
        if (kind == 1){
          if (closed > .5){ float lou = mix(1., .60 + .55*fract(li.y/.075), smoothstep(.05, .015, p.y)); c = shc*lou*(.85 + .2*fine); c *= 1. - .6*cov(w01.x, .485, .515, max(p.x, .01)); e2 = warm*on*.05; vec2 h2 = l - E.xy/E.z*.05 + so*.05; lit_ = max(lit_, inr(h2, wa, wb)); }
          else if (st == 2 && hd > .45){ float cut = 1. - (hd - .45)*1.6; float rs = step(cut, w01.y); c = mix(vec3(.03, .035, .04), vec3(.62, .60, .56)*(.8 + .25*step(.2, fract(li.y/.06))), rs); lit_ *= mix(.5, 1., rs); if (rs < .5){ c += refl*fres; e2 = warm*on*.16; } }
          else {
            float bars = max(1. - rect(w01, vec2(.07, .035), vec2(.93, .965), pf/(wb - wa)), cov(w01.x, .455, .545, p.x/(wb.x - wa.x))); if (st != 1) bars = max(bars, max(cov(fract(w01.y*3. + .02), 0., .045, p.y*3./(wb.y - wa.y)), 0.));
            float cur = smoothstep(.15, .5, abs(w01.x - .5) + .16*sin(li.y*1.2 + hd*9.)*.3 - .1*hd)*step(.35, hd); vec3 room = mix(vec3(.022, .021, .02), vec3(.42, .39, .33)*.55, cur*.8);
            vec3 frc = hd < .7 ? vec3(.68, .66, .60) : shc; e2 = warm*on*(.06 + .34*exp(-3.*length((w01 - vec2(.3 + .4*hc, .72))*vec2(.8, 1.1))) + .12*cur)*(1. - bars); room += on*warm*.05; c = mix(room*(uAmb*.8 + .2*uSunCol*lit_), frc*(uAmb*.7 + uSunCol*max(S.z, 0.)*lit_*.9), bars); c += refl*fres*(1. - bars)*1.; o = vec4(0.);
            c /= max(uAmb*.9 + uSunCol*max(S.z, 0.)*.5, vec3(.02)); // brought back to an albedo-like range, lit again below
            lit_ = .5; g2 = 1.;
          }
        } else if (kind == 2){
          float roll = step(hc, .2); vec3 fc = SIGN[int(mod(s1*3. + s2, 8.))]*.8; vec2 m = w01; float bars = 1. - rect(m, vec2(.03), vec2(.97, .975), p/(wb - wa)); bars = max(bars, cov(fract(m.x*2.), 0., .035, p.x*2./(wb.x - wa.x)));
          float lamp = smoothstep(.2, .9, uNight), sid = s1*1.3 + s2*.7 + cx; vec3 rm = room(l - wa, wb - wa, normalize(vec3(-E.xy, E.z)), sid, lamp);
          if (roll > .5){ c = vec3(.40, .40, .39)*(.7 + .4*step(.3, fract(li.y/.11))); float gr = texture(uNoise, li*.22 + s1*.3).b; vec3 tag = mix(vec3(.05, .05, .07), mix(vec3(.45, .43, .40), vec3(.10, .20, .30), step(.7, hd)), step(.5, hd)); c = mix(c, tag, smoothstep(.55, .58, gr)*(1. - smoothstep(.63, .66, gr))*step(.35, hd)*step(li.y, 2.1)); }
          else { c = mix(vec3(.01), fc, bars); g2 = .3*bars; e2 = (1. - bars)*(rm*(1. - fres) + refl*(fres + .03))/2.2; ao = 1.; if (l.y < wa.y + .32){ c = fc*.8; e2 *= 0.; } }
        } else if (kind == 3){
          float back = (li.y - wa.y)/(wb.y - wa.y); float gl = rect(vec2(mod(li.x, 1.5), li.y), vec2(.12, 0.), vec2(1.38, 2.15), p); c = mix(wall*.9, vec3(.05, .055, .06), gl); c = mix(c, vec3(.55, .52, .47), gl*step(.55, hash2(vec2(floor(li.x/1.5) + cx, f + s1)))*.8);
          lit_ = S.z > .02 ? step(hit.y, wb.y)*step(wa.y - 1., hit.y) : 0.; c *= mix(.55, 1., lit_); e2 = gl*warm*on*.16; g2 = gl*.4;
        } else if (kind == 4){
          float mu = max(cov(fract(li.x/1.5), 0., .045, p.x/1.5), 0.); c = mix(mix(vec3(.02, .035, .045), vec3(.03, .05, .05), hd), vec3(.30), mu); c += refl*(fres + .16)*(1. - mu)*.9; e2 = warm*mix(1., .8, hd)*on*.2*(1. - mu); g2 = 1.; }
        else { vec3 dc = st == 4 ? vec3(.36, .37, .37) : mix(SHUT[int(mod(s2 + 3., 8.))], vec3(.12, .06, .035), .55); vec2 pn = fract(w01*vec2(2., 3.)); float pan = rect(pn, vec2(.16, .1), vec2(.84, .9), vec2(.02)); c = dc*(.75 + .35*pan); if (w01.y > .86){ c = vec3(.03) + refl*fres; } }
        if (in_ < .5){ c = wall*.82; lit_ = 0.; e2 *= 0.; g2 = 0.; }                              // the reveal
        a = mix(a, c, hole); em = e2*hole; sun = mix(1., lit_, hole); gloss = g2*hole; ao = mix(1., in_ < .5 ? .62 : .78, hole);
      }
      if (kind == 2){                                                                             // the fascia above a shop
        vec3 fc = SIGN[int(mod(s1*3. + s2, 10.))]*(.85 + .3*fine); float fa = cov(q.y, gf - .9, gf - .28, p.y)*cov(q.x, .12, L - .12, p.x); a = mix(a, fc, fa); em += fa*fc*.12*uNight; a *= 1. - .3*cov(q.y, gf - 1.0, gf - .9, p.y); }
    }
    // past the resolution of a window, their average
    float far = smoothstep(.55, 1.5, pm); vec3 avg = wall*(st == 3 ? .5 : .76)*(.85 + .2*big); a = mix(a, avg, far); gloss *= 1. - far; sun = mix(sun, .82, far); em = mix(em, vec3(1., .66, .34)*.09*smoothstep(.25, 1., uNight)*step(.0, H), far);
  }
  float sh = shadow(vW, n0)*sun; if (gloss > 0.) n = n0; ao *= .62 + .38*smoothstep(0., 7., q.y);
  vec3 c = lit(a, n, vW, sh, ao, gloss*.5) + em*2.2;
  o = vec4(haze(c, vW), 1.);
}`;

// Walls that a photographed front replaces are taken out of their tile: { 'i_j': [wall numbers] }. Tiles may arrive before or after the list.
let cover = null; const waiting = [];
function cut(g, key) { const l = cover[key], x = g.index; if (l && x) { for (const k of l) x.array.fill(0, g.userData.wall + k * 6, g.userData.wall + k * 6 + 6); x.needsUpdate = true; } if (x) x.onUpload(function () { this.array = null; }); }
export const covered = (key, i) => !!cover?.[key]?.includes(i);
export function cutWalls(c) { cover = c || {}; for (const [g, key] of waiting.splice(0)) cut(g, key); }
const tex = (n, srgb) => { const t = new THREE.TextureLoader().load(`./facades/${n}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return { value: t }; };
const shared = { uDet: tex('plaster'), uTiles: tex('tiles', true), uTilesN: tex('tilesn') };
let fresh = null;
export const buildingMaterial = (uniforms) => { if (fresh && uniforms.uT) { const t = uniforms.uT.value, key = Math.round((t.x + 5120) / 512) + '_' + Math.round((6144 - t.y) / 512 - 1), g = fresh; fresh = null; if (cover) cut(g, key); else waiting.push([g, key]); } return makeMaterial({ vs: VS, fs: FS, uniforms: { ...uniforms, ...shared } }); };
export function buildingGeometry(b) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(b.P, 3)); g.setAttribute('aN', new THREE.BufferAttribute(b.Q, 4)); g.setAttribute('aW', new THREE.BufferAttribute(b.W, 2));
  g.setAttribute('aI', new THREE.BufferAttribute(b.I, 4)); g.setAttribute('aD', new THREE.BufferAttribute(b.D, 2)); g.setIndex(new THREE.BufferAttribute(b.X, 1)); g.computeBoundingSphere();
  let nr = b.I.length / 4; while (nr > 0 && b.I[nr * 4 - 1] !== 3) nr -= 4; g.userData.wall = b.X.length - (b.I.length / 4 - nr) / 4 * 6;                  // walls come after the roofs, four corners and six indices each
  for (const k in g.attributes) g.attributes[k].onUpload(function () { this.array = null; }); fresh = g; return g;
}
