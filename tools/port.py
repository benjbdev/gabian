"""Finds the moored boats of the Vieux-Port in the aerial photograph: straightens the photo along each pontoon, reads the bow tips off the outline,
and writes public/harbour/port.json. Usage: python port.py <raw_dir> <city.bin> <prep.pkl> <out.json> [debug.png]"""
import sys, json, gzip, struct, math, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.signal import find_peaks
RAW, CITY, PREP, OUT = sys.argv[1:5]; DBG = sys.argv[5] if len(sys.argv) > 5 else None
from shapely.geometry import Polygon, LineString, box
from shapely import affinity, prepared
import pickle, warnings; warnings.filterwarnings('ignore'); np.seterr(all='ignore')
water = pickle.load(open(PREP, 'rb'))['water'].intersection(box(891000, 6246000, 892900, 6247300)); WAT = prepared.prep(affinity.translate(affinity.affine_transform(water, [1, 0, 0, -1, 0, 0]), -892120, 6246144))
b = open(CITY, 'rb').read(); b = gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b; n = struct.unpack('<I', b[:4])[0]; H = json.loads(b[4:4+n])['s']
pi = np.frombuffer(b, '<f4', H['pi'][2], 4 + n + H['pi'][1]).reshape(-1, 5)
W = np.zeros((4096, 4096, 3), 'f4')                                       # world x -1024..1024, z -1024..1024 at .5 m
for i in (4, 5):
    for j in (5, 6): W[(6-j)*2048:(7-j)*2048, (i-4)*2048:(i-3)*2048] = np.asarray(Image.open(f'{RAW}/ortho_{i}_{j}.jpg').convert('RGB'))
def px(x, z): return np.stack([ndi.map_coordinates(W[..., c], [(z + 1024)*2 - .5, (x + 1024)*2 - .5], order=1) for c in range(3)], -1)
lum = lambda c: c @ np.array([.3, .59, .11])
def strip(a, b, v0, v1, res=.25, slant=0.):
    """photo along a->b (u) and to its left-hand side n (v)"""
    L = np.hypot(*(b-a)); u = (b-a)/L; nrm = np.array([u[1], -u[0]]); U = np.arange(0, L, res); V = np.arange(v0, v1, res); uu, vv = np.meshgrid(U, V); s = uu + vv*slant
    return U, V, nrm, px(a[0] + u[0]*s + nrm[0]*vv, a[1] + u[1]*s + nrm[1]*vv)
def refine(a, b):
    """slide both ends sideways until the grey deck lies under the line"""
    U, V, nr, S = strip(a, b, -5, 5.01); Y = lum(S); sat = S.max(-1) - S.min(-1); best = (1e9, 0, 0); n = Y.shape[1]; t = np.linspace(0, 1, n); c = np.arange(n)
    for p in np.arange(-2.5, 2.51, .25):
        for q in np.arange(-2.5, 2.51, .25):
            o = p + (q-p)*t; lane = lambda d, A: A[np.clip(((o + d + 5)/.25).astype(int), 0, len(V)-1), c]
            m = np.stack([lane(d, Y) for d in (-.7, -.35, 0, .35, .7)]); r = np.abs(m - 118).clip(0, 60).mean() + 1.2*lane(0, sat).mean() + .25*m.std(1).mean() + .4*(p*p+q*q)**.5
            if r < best[0]: best = (r, p, q)
    return a + nr*best[1], b + nr*best[2], best
def boats(a, b, half, side):
    if side < 0: a, b = b, a
    best = None
    for sl in np.arange(-.24, .241, .04):                                  # boats lie a little askew: take the slant with the clearest gaps
        U, V, nr, S = strip(a, b, half, half + 19, slant=sl); Y = lum(S); m = ndi.uniform_filter((Y > 84).astype('f4'), (3, 1)); p = m[8:36].mean(0); g = np.abs(np.diff(ndi.gaussian_filter1d(p, 1.2))).mean() - .03*abs(sl)
        if best is None or g > best[0]: best = (g, sl, U, V, nr, S, Y)
    _, sl, U, V, nr, S, Y = best; wat = (S[..., 2] > S[..., 0] + 8) & (Y < 74); m = ndi.binary_opening((Y > 80) | ((Y > 46) & ~wat), np.ones((2, 2))); h = np.zeros(len(U)); R = []
    for i in range(len(U)):
        ln = 0
        for k in range(4, len(V)):
            if m[k, i]: ln = V[k] - half
            elif V[k] - half - ln > 1.8: break
        h[i] = ln
    hs = ndi.gaussian_filter1d(h, 1.3); pk, _ = find_peaks(np.r_[0, hs, 0], prominence=.45, distance=7, height=3.4); pk = pk - 1
    # cut the row at the valleys between the tips
    cut = [0]*(len(pk) + 1)
    for q in range(len(pk) + 1):
        i0, i1 = (pk[q-1] if q else max(0, pk[0] - 14) if len(pk) else 0), (pk[q] if q < len(pk) else min(len(U)-1, pk[-1] + 14) if len(pk) else 0); cut[q] = i0 + int(np.argmin(hs[i0:i1+1])) if i1 > i0 else i0
    for q, k in enumerate(pk):
        L = min(h[max(0, k-2):k+3].max() + .1, 17.5); l, r = U[cut[q]], U[cut[q+1]]; w0 = .95 + .235*L; sp = r - l; k2 = max(1, round(sp/w0*.8)) if sp > w0*1.75 else 1
        for e in range(k2):
            c = U[k] if k2 == 1 else l + (e + .5)*sp/k2; j = min(int(c/.25), len(U)-1); Lq = L if k2 == 1 else np.median(h[max(0, j-3):j+4])
            if Lq < 3.6: continue
            R.append([c, max(3.9, Lq), j])
    # settle: a boat needs its beam; push neighbours apart, drop the shortest where there is no room
    R.sort(); beam = lambda L: .82 + .225*L
    for _ in range(60):
        bad = 0
        for i in range(len(R)-1):
            need = (beam(R[i][1]) + beam(R[i+1][1]))/2 + .28; d = need - (R[i+1][0] - R[i][0])
            if d > .02: bad += 1; R[i][0] -= d/2; R[i+1][0] += d/2
        if not bad: break
        if _ % 12 == 11:
            ov = [((beam(R[i][1]) + beam(R[i+1][1]))/2 + .28 - (R[i+1][0] - R[i][0]), i) for i in range(len(R)-1)]; o, i = max(ov)
            if o > .1: R.pop(i if R[i][1] < R[i+1][1] else i+1)
    u = (b-a)/np.hypot(*(b-a)); LL = np.hypot(*(b-a)); out = []
    for c, L, j in R:
        if c < beam(L)/2 - .3 or c > LL - beam(L)/2 + .6: continue
        d = nr + u*sl; d /= np.hypot(*d); gap = .75; mid = a + u*c + d*(half + gap + L/2); q = S[int(L*.25/.25)+4:max(int(L*.8/.25), 12), max(0, j-2):j+3].reshape(-1, 3); q = q[lum(q) > 40] if (lum(q) > 40).any() else q; col = np.median(q, 0) if len(q) else np.array([200., 200, 200])
        out.append([mid[0], mid[1], math.atan2(-d[1], d[0]), L] + col.tolist())
    return out
rafts = [LineString([(x1, z1), (x2, z2)]).buffer(w/2, cap_style=2) for x1, z1, x2, z2, w in pi if w > 5 and -300 < x1 < 600 and -900 < z1 < -430]      # floating club houses
P = []
for x1, z1, x2, z2, w in pi:
    L = math.hypot(x2-x1, z2-z1); m = ((x1+x2)/2, (z1+z2)/2)
    if L < 30 or w > 3 or not (-300 < m[0] < 600 and -860 < m[1] < -430): continue
    if abs(x2-x1) > abs(z2-z1): continue                                      # walkways along the quay
    P.append((np.array([x1, z1], float), np.array([x2, z2], float)))
P.append((np.array([-98., -640.]), np.array([-114., -735.])))                 # one the map has forgotten
P += [(np.array(p[:2]), np.array(p[2:])) for p in ([-129.5, -310.2, -120.5, -360.6], [-103.8, -363.3, -96.3, -319.9])]
pont, B = [], []
for a, b_ in P:
    a, b2, s = refine(a, b_); pont.append([*a, *b2]); k = [boats(a, b2, 1.15, s_) for s_ in (1, -1)]; B += k[0] + k[1]; print([round(v) for v in (*a, *b2)], 'shift', s[1:], 'boats', len(k[0]), len(k[1]))
    # a boat lying across the outer end
    o, i = (a, b2) if WAT.contains(LineString([a, a + (a-b2)/np.hypot(*(a-b2))*4]).buffer(1)) else (b2, a); u = (o-i)/np.hypot(*(o-i)); v = np.array([-u[1], u[0]]); best = (0,)
    for g in (1.6, 2.1, 2.6, 3.1):
        t = np.arange(-9, 9, .5); y = lum(px(o[0] + u[0]*g + v[0]*t, o[1] + u[1]*g + v[1]*t)) > 95; l = ndi.label(y)[0]; k = l[18] or l[16] or l[20]
        if k and (l == k).sum() > best[0]: best = ((l == k).sum(), g, t[l == k].mean())
    if best[0] >= 9: c = o + u*(1.5 + best[0]*.065) + v*best[2]; B.append([c[0], c[1], math.atan2(-v[1], v[0]), best[0]*.5, 215, 215, 210])
for x1, z1, x2, z2 in ([118, -487.5, 250, -517.0], [262, -520, 276, -523.5]):                     # moored straight to the Quai de Rive Neuve
    a, b2 = np.array([x1, z1], float), np.array([x2, z2], float); B += boats(a, b2, .2, 1); print('quay', len(B))
# nobody shares water with the boats of another pontoon
B.sort(key=lambda q: -q[3]); K = []
def corners(q, s=1.):
    c, s_ = math.cos(q[2]), -math.sin(q[2]); L, w = q[3]*s, (.82 + .225*q[3])*.9; return [(q[0] + c*t*L/2, q[1] + s_*t*L/2, w/2) for t in (-.85, -.45, 0, .45, .85)]
def hull(q, g=.25): c, s_ = math.cos(q[2]), -math.sin(q[2]); L, w = q[3]/2, (.82 + .225*q[3])/2 - g; return Polygon([(q[0] + c*u*L - s_*v*w, q[1] + s_*u*L + c*v*w) for u, v in ((-1, -.8), (.2, -1), (1, 0), (.2, 1), (-1, .8))])
SPECIAL = [LineString([(289, -742), (278, -806)]).buffer(16), LineString([(319, -745), (303, -822)]).buffer(16)]          # large craft alongside: placed by hand in boats.js
OPEN = prepared.prep(WAT.context.buffer(-1.6))
print(len(B)); B = [q for q in B if (OPEN if q[3] > 9 else WAT).contains(hull(q)) and not any(r.intersects(hull(q)) for r in rafts + SPECIAL)]
for q in B:
    cq = corners(q)
    if all(math.hypot(q[0]-r[0], q[1]-r[1]) > (q[3]+r[3])/2 + 2 or min(math.hypot(a[0]-c[0], a[1]-c[1]) - (a[2]+c[2])*.8 for a in cq for c in corners(r)) > 0 for r in K): K.append(q)
print(len(B), '->', len(K), 'boats, length', np.percentile([q[3] for q in K], [5, 25, 50, 75, 95]).round(1))
json.dump(dict(pontoons=[[round(v, 2) for v in p] for p in pont], boats=[[round(q[0], 2), round(q[1], 2), round(q[2], 3), round(q[3], 1), *[int(v) for v in q[4:]]] for q in K]), open(OUT, 'w'), separators=(',', ':'))
if DBG:
    im = Image.fromarray(W.astype('u1')).crop((1200, 0, 3400, 1300)).resize((4400, 2600)); d = ImageDraw.Draw(im); T = lambda x, z: (((x+1024)*2 - 1200)*2, ((z+1024)*2)*2)
    for x, z, a, L, *c in K:
        cs, s, w = math.cos(a), -math.sin(a), (.82 + .225*L)/2; d.line([T(x + cs*u*L/2 - s*v*w, z + s*u*L/2 + cs*v*w) for u, v in ((-1, -.8), (.2, -1), (1, 0), (.2, 1), (-1, .8), (-1, -.8))], fill=(255, 40, 40), width=1)
    for p in pont: d.line([T(*p[:2]), T(*p[2:])], fill=(0, 255, 255), width=1)
    im.save(DBG)
