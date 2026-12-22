"""The street level of the Vieux-Port: the plan of the ground (kerbs, water's edge, paving pattern) and everything standing on it.
Crossings, benches, bus stops and restaurants come from OpenStreetMap, roads, buildings and quays from BD TOPO; the rest is set out along the real kerbs as the street photos show it.
Usage: python street.py <raw> <cache> <tiles> <out.json> [ground.bin]      python street.py ../raw ../cache ../public/data/t ../public/street/street.json"""
import sys, json, pickle, os, gzip, re, numpy as np, shapely
from shapely.geometry import box, Point, LineString, Polygon
from shapely.ops import unary_union, linemerge
from shapely.strtree import STRtree
from scipy.spatial import cKDTree
from pyproj import Transformer
RAW, CACHE, TD, OUT = sys.argv[1:5]; GOUT = sys.argv[5] if len(sys.argv) > 5 else os.path.dirname(OUT) + '/ground.bin'; sys.argv = sys.argv[:1]; sys.path.insert(0, os.path.dirname(__file__)); from facades import read
OX, OY = 892120, 6246144; tr = Transformer.from_crs(4326, 2154, always_xy=True); rnd = np.random.RandomState(5)
loc = lambda g: shapely.transform(shapely.force_2d(g), lambda c: np.c_[c[:, 0] - OX, OY - c[:, 1]])
X0, Z0, X1, Z1 = -420, -1060, 860, -230; Z = box(X0, Z0, X1, Z1); G = pickle.load(open(CACHE + '/prep.pkl', 'rb')); ZL = box(OX + X0 - 60, OY - Z1 - 60, OX + X1 + 60, OY - Z0 + 60)
B = unary_union([loc(b[0]).buffer(0) for b in G['blds'] if b[0].intersects(ZL)]); wat = loc(G['water'].intersection(ZL)).buffer(0)
R = []
for r in G['roads']:
    if r['pos'] != 0 or r['foot'] or r['dirt'] or r['steps']: continue
    l = LineString(np.c_[r['xyz'][:, 0] - OX, OY - r['xyz'][:, 1]])
    if l.intersects(Z.buffer(60)) and l.length > .5: R.append(dict(l=l, h=r['half'], n=r['name'] or '', way=r['way'], lanes=r['lanes'], imp=int(r['imp'])))
raw = unary_union([r['l'].buffer(r['h'], cap_style='round') for r in R]); T = STRtree([r['l'] for r in R]); near = lambda p: R[int(T.nearest(p))]
# kerbs: no notches where two widths meet, corners rounded to 3 m, islands thinner than a metre gone
road = raw.buffer(1., join_style='mitre').buffer(-2.2).buffer(1.2); gaps = raw.buffer(3.2).buffer(-3.2).difference(road); isl = [Polygon(h) for p in getattr(raw, 'geoms', [raw]) for h in p.interiors]; keep = unary_union([i.buffer(-.55).buffer(.55) for i in isl if i.area < 900])
road = unary_union([road, gaps]).difference(keep).difference(B.buffer(.35)).difference(wat.buffer(.9)).buffer(-.05).buffer(.05).simplify(.02); road = unary_union([p for p in getattr(road, 'geoms', [road]) if p.area > 12]); shapely.prepare(road); shapely.prepare(B); shapely.prepare(wat)
nodes = {}
for r in R:
    for c in (r['l'].coords[0], r['l'].coords[-1]): nodes[(round(c[0]), round(c[1]))] = nodes.get((round(c[0]), round(c[1])), 0) + 1
J = [Point(k) for k, v in nodes.items() if v > 2]; JT = STRtree(J); jd = lambda p: p.distance(J[int(JT.nearest(p))])
def head(l, s): a, b = l.interpolate(max(0, s - .5)), l.interpolate(min(l.length, s + .5)); d = np.array([b.x - a.x, b.y - a.y]); return d/max(np.hypot(*d), 1e-6)
ang = lambda d: float(np.arctan2(-d[1], d[0])); f = lambda *a: [round(float(v), 2) for v in a]; out = {}
lines = lambda g: [np.array(k.coords) for p in getattr(g, 'geoms', [g]) for k in [p.exterior, *p.interiors]]
# ---------------------------------------------------------------- the plan of the ground, half-metre cells
C = .5; W, H = int((X1 - X0)/C), int((Z1 - Z0)/C); gx, gz = np.meshgrid(X0 + (np.arange(W) + .5)*C, Z0 + (np.arange(H) + .5)*C); P = np.c_[gx.ravel(), gz.ravel()]
def sdf(g):                                            # metres to the outline, negative inside
    S, E = [], []
    for c in lines(g.intersection(Z.buffer(30))):
        for a, b in zip(c[:-1], c[1:]):
            n = max(1, int(np.hypot(*(b - a))/.2)); t = np.linspace(0, 1, n + 1); S.append(np.c_[a[0] + (b[0] - a[0])*(t[:-1] + .5/n), a[1] + (b[1] - a[1])*(t[:-1] + .5/n)]); E.append(np.repeat([[*a, *b]], n, 0))
    S, E = np.vstack(S), np.vstack(E); _, k = cKDTree(S).query(P, k=3, workers=-1); d = np.full(len(P), 1e9)
    for q in k.T: a, b = E[q, :2], E[q, 2:]; v = b - a; t = np.clip(((P - a)*v).sum(1)/np.maximum((v*v).sum(1), 1e-12), 0, 1)[:, None]; d = np.minimum(d, np.hypot(*(P - a - v*t).T))
    return np.where(shapely.contains_xy(g, P[:, 0], P[:, 1]), -d, d)
rd, wd, bd = sdf(road), sdf(wat), sdf(B); D = dict(r=rd.reshape(H, W), w=wd.reshape(H, W), b=bd.reshape(H, W))
def at(k, x, z): u, v = np.clip((np.asarray(x) - X0)/C - .5, 0, W - 1.001), np.clip((np.asarray(z) - Z0)/C - .5, 0, H - 1.001); i, j = u.astype(int), v.astype(int); u, v = u - i, v - j; a = D[k]; return (a[j, i]*(1 - u) + a[j, i + 1]*u)*(1 - v) + (a[j + 1, i]*(1 - u) + a[j + 1, i + 1]*u)*v
# paving: every straight stretch of street or quay has its own bearing and materials; cells take the nearest
QUAY = re.compile('Quai|Rive Neuve|Belges', re.I); quayside = lambda r: QUAY.search(r['n']) is not None; tab, seg = {}, []
def label(d, road_m, pave_m): k = 1 if road_m else 4; a = round(np.degrees(np.arctan2(d[1], d[0])) % 180/1.5/k)*k % 120; return tab.setdefault((a, road_m, pave_m), len(tab))
QL = unary_union([r['l'] for r in R if quayside(r)])
square = lambda x, z: 256 < x < 321 and -905 < z < -790     # before the town hall: narrow strips of brown stone, street and all
for r in R:
    c = np.array(r['l'].simplify(.6).coords); port = quayside(r) or (not r['n'] and r['h'] < 3.2 and Point((a + b)/2).distance(QL) < 22) or (re.search('Canebi|R.publique|Reine Elis', r['n']) and r['l'].centroid.distance(Point(640, -790)) < 160)
    for a, b in zip(c[:-1], c[1:]):
        L = np.hypot(*(b - a)); n = max(1, int(L/1.5)); d = (b - a)/max(L, 1e-6)
        for t in (np.arange(n) + .5)/n:
            x, z = a + (b - a)*t; sett = port and not (z < -700 and x < 256) and not (z > -500 and x < 4); m = 2 if square(x, z) else 1 if sett else 0
            q = 4 if m == 2 else (3 if z < -700 else 0) if port and not sett else 1 if port else 5 if re.search('Orves|Thiars|Huiles|Mairie|Fran|Pythéas|Davso|Beauvau|Paradis|Tasso|Loge|Breteuil', r['n']) else 0
            seg.append((x, z, *a, *b, label(d, m, q), r['h']))
S = np.array(seg); K = 14; dk, kk = cKDTree(S[:, :2]).query(P, k=K, workers=-1); lab = S[:, 6].astype(int)[kk]; dd = np.empty_like(dk)
for q in range(K): s = S[kk[:, q]]; a, v = s[:, 2:4], s[:, 4:6] - s[:, 2:4]; t = np.clip(((P - a)*v).sum(1)/np.maximum((v*v).sum(1), 1e-12), 0, 1)[:, None]; dd[:, q] = np.hypot(*(P - a - v*t).T)
o = dd.argmin(1); i = np.arange(len(P)); L1, d1 = lab[i, o], dd[i, o]; d2 = np.where(lab == L1[:, None], 99, dd).min(1); mar = np.minimum((d2 - d1)/2, 6)
def paint(mask_d, lb):                                 # inside where mask_d > 0; the boundary runs along mask_d = 0
    global L1, mar; m = mask_d > 0; L1 = np.where(m, lb, L1); mar = np.minimum(np.where(m, mask_d, np.minimum(mar, -mask_d)), 6)
edge = [(a, b) for c in lines(wat.intersection(Z)) for a, b in zip(c[:-1], c[1:]) if np.hypot(*(b - a)) > 1 and Z.buffer(-2).contains(Point((a + b)/2))]; ES = np.vstack([np.c_[a[0] + (b[0] - a[0])*t, a[1] + (b[1] - a[1])*t, np.full(len(t), k)] for k, (a, b) in enumerate(edge) for t in [np.linspace(0, 1, max(2, int(np.hypot(*(b - a)))))]]); ek = ES[:, 2].astype(int)[cKDTree(ES[:, :2]).query(P, workers=-1)[1]]
belges = (P[:, 0] > 545) & (P[:, 1] < -640) & (P[:, 1] > -858); paint(np.where(belges & (rd > -1), np.minimum(rd + .02, 6), -6), label(np.array([617 - 575, -663 + 833.]), 1, 2)); sq = np.minimum.reduce([P[:, 0] - 256, 321 - P[:, 0], P[:, 1] + 905, -790 - P[:, 1]]); paint(sq, label(np.array([1, -.165]), 2, 4))
el = np.array([label(b - a, 1, 6) for a, b in edge]); cop = np.where(wd < 3, .75 - wd, -6); m = cop > 0; L1 = np.where(m, el[ek], L1); mar = np.where(m, cop, np.minimum(mar, np.maximum(-cop, 0)))
# where in its lane a point of the carriageway lies, for tyre tracks and oil
r_ = np.array([(r['h'], max(1 if r['way'] else 2, int(round(2*r['h']/(3.3 if r['way'] else 3.4))))) for r in R]); rk = np.zeros(len(P), int); on = rd < .5; rk[on] = T.nearest(shapely.points(P[on])); rl = np.array([r['l'] for r in R]); od = np.zeros(len(P)); od[on] = shapely.distance(shapely.points(P[on]), rl[rk[on]]); ln = 2*r_[rk, 0]/r_[rk, 1]; even = r_[rk, 1] % 2 == 0; lane = np.where(even, np.abs(od % ln - ln/2), np.abs((od + ln/2) % ln - ln/2))
# off the road the same plane tells where there really is grass: under trees the aerial photo is green over paving too
def rings(e):
    if e['type'] == 'way': G = [e.get('geometry')]
    else: G = [m.get('geometry') for m in e.get('members', []) if m.get('role') == 'outer']
    for g in G:
        if g and len(g) > 3 and all(g): yield np.c_[tr.transform([q['lon'] for q in g], [q['lat'] for q in g])]
LAWN = {('landuse', 'grass'), ('landcover', 'grass'), ('surface', 'grass'), ('leisure', 'garden'), ('natural', 'scrub'), ('natural', 'wood'), ('landuse', 'flowerbed')}
lw = [loc(Polygon(c)).buffer(0) for e in json.load(open(f'{RAW}/osm_green.json'))['elements'] if LAWN & set(e.get('tags', {}).items()) for c in rings(e)]; lw = unary_union([g for g in lw if g.intersects(Z)]).buffer(-.2); shapely.prepare(lw); off = rd >= .5; lawn = np.zeros(len(P), bool); lawn[off] = shapely.contains_xy(lw, P[off, 0], P[off, 1]); lane = np.where(off, np.where(lawn, 0, 2.55), lane); print('lawn', int(lawn.sum()/4), 'm2')
print(len(tab), 'bearings'); assert len(tab) < 256
b8 = lambda a, s=40, o=128: np.clip(np.round(a*s + o), 0, 255).astype('u1'); planes = [b8(rd), b8(wd), b8(bd, 40, 0), b8(lane, 100, 0), L1.astype('u1'), b8(mar, 40, 0)]
hd = dict(x=X0, z=Z0, cell=C, w=W, h=H, tab=[[a*1.5, m, q] for (a, m, q), _ in sorted(tab.items(), key=lambda t: t[1])])
with gzip.open(GOUT, 'wb', 9) as F: h = json.dumps(hd).encode(); F.write(len(h).to_bytes(4, 'little') + h); [F.write(np.diff(p.reshape(H, W), axis=1, prepend=np.zeros((H, 1), 'u1')).astype('u1').tobytes()) for p in planes]
print('ground', os.path.getsize(GOUT)//1024, 'KB')
# kerbs, walked with the carriageway on the left as seen on the map; 1: wide pale slabs, 0: granite kerb
kb = []
for c in lines(road):
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; n = max(4, int(s[-1]/2.)); u = np.unique(np.r_[np.linspace(0, s[-1], n), s]); q = np.c_[np.interp(u, s, c[:, 0]), np.interp(u, s, c[:, 1])]; q = q[np.r_[True, np.hypot(*np.diff(q, axis=0).T) > .04]]
    m = (q[:-1] + q[1:])/2; v = np.diff(q, axis=0); v /= np.hypot(*v.T)[:, None]; side = at('r', m[:, 0] - v[:, 1]*.3, m[:, 1] + v[:, 0]*.3) - at('r', m[:, 0] + v[:, 1]*.3, m[:, 1] - v[:, 0]*.3)
    if np.median(side) < 0: q = q[::-1]
    ok = (q[:, 0] > X0 + 2) & (q[:, 0] < X1 - 2) & (q[:, 1] > Z0 + 2) & (q[:, 1] < Z1 - 2) & (at('w', *q.T) > .3) & (at('b', *q.T) > .3); st = np.array([int(quayside(near(Point(p))) and not (p[1] < -700 and p[0] < 256)) for p in q]); a = 0
    while a < len(q):
        if not ok[a]: a += 1; continue
        b = a
        while b + 1 < len(q) and ok[b + 1] and st[b + 1] == st[a]: b += 1
        e = min(b + 1, len(q) - 1) if b + 1 < len(q) and ok[b + 1] else b
        if e > a: kb.append([int(st[a])] + [round(float(v), 2) for p in q[a:e + 1] for v in p])
        a = b + 1
out['kerb'] = kb
# ---------------------------------------------------------------- what stands on it
occ = {}
def claim(x, z, r): occ.setdefault((int(x//4), int(z//4)), []).append((x, z, r))
def free(x, z, r): i, j = int(x//4), int(z//4); return all(np.hypot(x - q[0], z - q[1]) > r + q[2] for a in range(-2, 3) for b in range(-2, 3) for q in occ.get((i + a, j + b), ()))
def ok(x, z, r, kerb=.5): return X0 + 5 < x < X1 - 5 and Z0 + 5 < z < Z1 - 5 and at('r', x, z) > r + kerb and at('b', x, z) > r + .1 and at('w', x, z) > r + .6 and free(x, z, r)
def place(key, x, z, r, *row, kerb=.5):
    if not ok(x, z, r, kerb): return False
    claim(x, z, r); out.setdefault(key, []).append(f(x, z, *row)); return True
for gi in range(8, 13):
    for gj in range(10, 15):
        if os.path.exists(f'{TD}/{gi}_{gj}.bin'):
            s = read(f'{TD}/{gi}_{gj}.bin')[1]
            if 'tp' in s:
                for a, b, _ in s['tp'].reshape(-1, 3): claim(a/100 - 5120 + gi*512, b/100 + 6144 - (gj + 1)*512, .45)
def osm(n):
    for e in json.load(open(f'{RAW}/osm_{n}.json'))['elements']:
        if 'lat' in e: x, y = tr.transform(e['lon'], e['lat'])
        elif e.get('geometry'): x, y = np.mean([tr.transform(p['lon'], p['lat']) for p in e['geometry']], 0)
        else: continue
        p = Point(x - OX, OY - y)
        if Z.contains(p): yield p, e.get('tags', {})
STREET = list(osm('street')); cr = []
for p, t in STREET:
    if t.get('highway') != 'crossing': continue
    r = near(p)
    if p.distance(r['l']) > 4 or any(p.distance(q[0]) < 4.5 for q in cr): continue
    s = r['l'].project(p); q = r['l'].interpolate(s); cr.append((q, head(r['l'], s), r['h'], r))
out['cross'] = [f(q.x, q.y, ang(d), 2*h) for q, d, h, _ in cr]; CT = STRtree([c[0] for c in cr]); cd = lambda p: p.distance(cr[int(CT.nearest(p))][0])
# the market, along the water of the quai des Belges in front of the boats
q0, q1 = np.array([589.5, -776.]), np.array([601., -729.]); d = (q1 - q0)/np.hypot(*(q1 - q0)); e = min(edge, key=lambda e: LineString(e).distance(Point(q0))); d = (e[1] - e[0])/np.hypot(*(e[1] - e[0])); d = d if d[1] > 0 else -d; n = np.array([-d[1], d[0]]); n = n if n[0] > 0 else -n; w0 = e[0] + d*((np.array([0, -790.]) - e[0])[1]/d[1]); out['stall'] = []
for k in range(11):
    p = w0 + d*(2 + 4.1*k) + n*(5.2 + .25*np.sin(k*2.3))
    if -791 < p[1] < -744 and at('w', *p) > 2.5: place('stall', *p, 1.5, float(np.arctan2(n[0], n[1])) + rnd.normal(0, .03))
for x, z, a in ((649., -742., 0.), (632, -858, 0), (560, -615, 0), (395, -848, 0)):              # newspaper kiosks on the first free spot near these
    r = near(Point(x, z)); done = False
    for u in np.arange(0, 26, 1.5):
        for w in np.arange(0, 6.28, .4):
            p = (x + u*np.cos(w), z + u*np.sin(w)); g = near(Point(p)); d = head(g['l'], g['l'].project(Point(p)))
            if not done and ok(*p, 2.3, 1.) and at('b', *p) > 6: done = place('kiosk', *p, 1.9, ang(d))
out['bench'] = []
for p, t in STREET:
    if t.get('amenity') == 'bench': r = near(p); d = head(r['l'], r['l'].project(p)); place('bench', p.x, p.y, .95, ang(d))
out['stop'] = []
for p, t in STREET:
    if t.get('highway') == 'bus_stop':
        r = near(p); q = r['l'].interpolate(r['l'].project(p)); v = np.array([p.x - q.x, p.y - q.y]); v /= max(np.hypot(*v), .1)
        for o in np.arange(1.7, 3.6, .3):
            w = np.array([q.x, q.y]) + v*(r['h'] + o)
            if at('r', *w) > 1.35 and at('b', *w) > 2.6 and at('w', *w) > 2 and free(*w, 2.): claim(*w, 1.2); [claim(*(w + np.array([v[1], -v[0]])*s), .9) for s in (-1.4, 1.4)]; out['stop'].append(f(*w, float(np.arctan2(-v[0], -v[1])))); break
# terraces: in front of the nearest street wall of every restaurant, cafe and bar
Wl = []
for gi in range(8, 13):
    for gj in range(10, 15):
        if not os.path.exists(f'{TD}/{gi}_{gj}.bin'): continue
        s = read(f'{TD}/{gi}_{gj}.bin')[1]
        if 'w' not in s: continue
        ox, oz = -5120 + gi*512, 6144 - (gj + 1)*512; w = s['w'].reshape(-1, 7)/40.
        for k in np.nonzero(s['wf'] == 2)[0]:
            a, b = np.array([ox + w[k][0], oz + w[k][1]]), np.array([ox + w[k][2], oz + w[k][3]]); L = np.hypot(*(b - a))
            if L > 2.2: Wl.append((LineString([a, b]), a, (b - a)/L, L, np.array([-(b - a)[1], (b - a)[0]])/L))
WT = STRtree([w[0] for w in Wl]); ter, shapes = [], []
def depth(m, t, n, wid):                               # how far out the whole width stays on the pavement and off the walls
    u = np.linspace(-wid/2, wid/2, max(3, int(wid/.5)))[:, None]
    for v in np.arange(.7, 9, .2):
        q = m + t*u + n*v
        if (at('r', *q.T) < .95).any() or (at('b', *q.T) < min(v - .35, .5)).any() or (at('w', *q.T) < 1.6).any(): return v - .2
    return 9.
for p, t in osm('pois'):
    kind = t.get('amenity')
    if kind not in ('restaurant', 'cafe', 'bar', 'pub', 'ice_cream', 'fast_food'): continue
    c = [Wl[int(i)] for i in WT.query(p.buffer(22))]; best = None
    for w in c:
        if w[0].distance(p) > 22: continue
        for wid in (8.4, 6.4, 4.6, 3.):
            wi = min(w[3] - .2, wid)
            if wi < 2.2: continue
            for du in (0, 1.6, -1.6, 3.2, -3.2):
                u = float(np.clip(w[0].project(p) + du, wi/2, w[3] - wi/2)); m = w[1] + w[2]*u; dep = min(depth(m, w[2], w[4], wi), 7.4)
                if dep < 1.7: continue
                box_ = Polygon([m + w[2]*a*wi/2 + w[4]*b for a, b in ((-1, 0), (1, 0), (1, dep), (-1, dep))])
                if any(box_.intersects(s) for s in shapes[-400:] if s.distance(p) < 40): continue
                sc = -w[0].distance(p)*.7 - abs(du)*.4 + min(dep, 6)*1.1 + wi*.5
                if best is None or sc > best[0]: best = (sc, m, w, wi, dep, box_)
            if best and best[2] is w and best[3] == wi: break
    if not best: continue
    _, m, w, wi, dep, bx = best; full = dep
    if dep > 3.2: dep = min(dep, 6.8)
    shapes.append(bx.buffer(-.04)); st = 1 if m[1] < -700 and m[0] < 256 and dep > 3 else 0 if dep > 3.4 else 2
    for a in np.arange(-wi/2 + .4, wi/2, .8):
        for b in np.arange(.4, dep + .3, .8): claim(*(m + w[2]*a + w[4]*b), .5)
    ter.append(f(m[0], m[1], np.arctan2(w[4][0], w[4][1]), wi, dep) + [t.get('name', ''), kind, st])
out['terrace'] = ter
big = lambda r: re.search('Quai|Canebi|République|Place|Cours|Rive Neuve|Belges', r['n'], re.I) is not None or r['imp'] <= 4
def along(dist, step):
    for c in lines(road.buffer(dist)):
        l = LineString(c)
        for s in np.arange(step/2, l.length, step): yield l.interpolate(s), head(l, s)
bol, post, bitt = [], [], []
for p, d in along(.2, 1.72):
    if not Z.contains(p): continue
    r = near(p); q = quayside(r) or r['n'].startswith('La Canebi'); west = q and p.y < -700 and p.x < 250
    if not (q or big(r)) or at('b', p.x, p.y) < .75 or at('w', p.x, p.y) < .9 or cd(p) < r['h'] + (2.3 if q else 2.8) or not free(p.x, p.y, .1): continue
    if west and at('w', p.x, p.y) < 40 and at('b', p.x, p.y) > 9: (bitt if len(bitt) == 0 or rnd.rand() < .8 else post).append(f(p.x, p.y))
    elif q: bol.append(f(p.x, p.y))
    elif rnd.rand() < .97: post.append(f(p.x, p.y))
out['bollard'], out['post'], out['bitt'] = bol, post, bitt
mast, lamp = [], []
for p, d in along(1.15, 6):
    if not Z.contains(p) or at('b', p.x, p.y) < 1 or at('w', p.x, p.y) < 1.6 or cd(p) < near(p)['h'] + 2 or not free(p.x, p.y, .4): continue
    r = near(p); quay = at('w', p.x, p.y) < 70 and at('w', p.x, p.y) < at('b', p.x, p.y)
    if quay and all(p.distance(Point(m[:2])) > 33 for m in mast): mast.append(f(p.x, p.y, ang(d))); claim(p.x, p.y, .5)
    elif not quay:
        q = r['l'].interpolate(r['l'].project(p)); v = (q.x - p.x, q.y - p.y)
        if all(p.distance(Point(m[:2])) > 21 for m in lamp) and all(p.distance(Point(m[:2])) > 16 for m in mast): lamp.append(f(p.x, p.y, ang(v))); claim(p.x, p.y, .4)
out['mast'], out['lamp'] = mast, lamp
# signals and signs at the crossings, tactile strips behind them
for q, d, h, r in cr:
    n = np.array([-d[1], d[0]]); main = big(r)
    for s in (1, -1):
        for o in np.arange(h - .5, h + 4, .1):
            c = np.array([q.x, q.y]) + n*s*o
            if at('r', *c) > .47: break
        else: continue
        if at('r', *c) < 1.2 and at('b', *c) > .8: out.setdefault('tact', []).append(f(*c, ang(d)))
        if main:
            if not place('light', *(c - d*s*2.35), .12, ang(d*s), kerb=.1): place('light', *(c - d*s*2.9 + n*s*.3), .12, ang(d*s), kerb=.1)
        elif rnd.rand() < .5: place('sign', *(c - d*s*2.3), .1, ang(d*s), 0, kerb=.1)
for k in J:
    r = near(k)
    for a in np.arange(0, 6.28, .5):
        p = np.array([k.x, k.y]) + 7.5*np.array([np.cos(a), np.sin(a)])
        if at('r', *p) < 1.5 and rnd.rand() < .5 and place('sign', *p, .1, rnd.randint(4)*np.pi/2 + ang(head(r['l'], r['l'].project(k))), rnd.randint(1, 6), kerb=.25): break
# big pots in twos and threes, bicycle hoops and litter bins on the quays
for p, d in along(1.5, 1.):
    r = near(p); n = np.array([-d[1], d[0]]); n = n if at('r', p.x + n[0], p.y + n[1]) > at('r', p.x, p.y) else -n
    if not quayside(r) or at('b', p.x, p.y) < 5: continue
    v = rnd.rand()
    if v < .028: [place('pot', *(np.array([p.x, p.y]) + d*o + n*rnd.uniform(0, .3)), .5, rnd.rand()*6.28, s) for o, s in ((0, rnd.uniform(.95, 1.2)), (1.15, rnd.uniform(.7, .95)), (-1.05, rnd.uniform(.6, .8)))[:rnd.randint(1, 4)]]
    elif v < .037: [place('hoop', *(np.array([p.x, p.y]) + d*o*1.05 + n*.5), .42, ang(n)) for o in range(rnd.randint(4, 8))]
    elif v < .046: place('bench', *(np.array([p.x, p.y]) + n*.9), .95, ang(d))
for p, d in along(.95, 3.):
    if quayside(near(p)) and rnd.rand() < .075 and len(out.get('bin', [])) < 70 and all(np.hypot(p.x - b[0], p.y - b[1]) > 16 for b in out.get('bin', [])): place('bin', p.x, p.y, .32, ang(d), kerb=.2)
for t in ter:
    if len(out.get('bin', [])) < 70 and rnd.rand() < .25: x, z, a, w, dp = t[:5]; s = 1 if rnd.rand() < .5 else -1; place('bin', x + np.cos(a)*s*(w/2 + .8) + np.sin(a)*.6, z - np.sin(a)*s*(w/2 + .8) + np.cos(a)*.6, .32, a)
# wheelie containers at street corners, bags against them and beside the terraces
cand = [(k.x, k.y) for k in J if at('w', k.x, k.y) < 160 or rnd.rand() < .3]; rnd.shuffle(cand)
def row(x, z, bags):
    p = Point(x, z); r = near(p); d = head(r['l'], r['l'].project(p)); return ang(d)
for k in cand:
    if len(out.get('cont', [])) >= 12: break
    for a in rnd.permutation(np.arange(0, 6.28, .4)):
        x, z = k[0] + 11*np.cos(a), k[1] + 11*np.sin(a); h = row(x, z, 0)
        if .85 < at('r', x, z) < 2.6 and all(np.hypot(x - c[0], z - c[1]) > 45 for c in out.get('cont', [])) and place('cont', x, z, .85, h, kerb=.1):
            e = np.array([np.cos(h), -np.sin(h)]); [place('bags', *(np.array([x, z]) + e*s*1.35), .45, rnd.rand()*6.28, rnd.randint(3), kerb=.1) for s in (1, -1)[:rnd.randint(1, 3)]]; break
for t in [ter[i] for i in rnd.permutation(len(ter))]:
    if len(out.get('bags', [])) >= 25: break
    x, z, a, w, dp = t[:5]; s = 1 if rnd.rand() < .5 else -1
    if at('w', x, z) < 220: place('bags', x + np.cos(a)*s*(w/2 + .7) + np.sin(a)*.65, z - np.sin(a)*s*(w/2 + .7) + np.cos(a)*.65, .45, a + rnd.normal(0, .5), rnd.randint(3), kerb=.2)
# along the water: mooring bollards every dozen metres, rings between
for a, b in edge:
    L = np.hypot(*(b - a)); d = (b - a)/L; n = np.array([-d[1], d[0]]); n = n if at('w', *((a + b)/2 + n*.6)) > 0 else -n
    if L < 6: continue
    for k, s in enumerate(np.arange(3, L - 2, 5.5)):
        p = a + d*s + n*.42
        if at('b', *p) < 1.2 or at('r', *p) < .8: continue
        out.setdefault('moor' if k % 2 == 0 else 'ring', []).append(f(*p, ang(d)))
# iron covers and gratings in the ground; paint on the road
for p, d in along(.72, 1.):
    if Z.contains(p) and rnd.rand() < .035 and at('b', p.x, p.y) > .8 and quayside(near(p)): out.setdefault('grate', []).append(f(p.x - (-d[1])*0, p.y, ang(d)))
for r in R:
    for s in np.arange(rnd.uniform(4, 18), r['l'].length, 23):
        d = head(r['l'], s); q = r['l'].interpolate(s); o = rnd.uniform(-.6, .6)*r['h']; x, z = q.x - d[1]*o, q.y + d[0]*o
        if Z.contains(Point(x, z)) and at('r', x, z) < -.8: out.setdefault('hole', []).append(f(x, z, rnd.rand()*6.28))
for _ in range(9000):
    x, z = rnd.uniform(X0 + 5, X1 - 5), rnd.uniform(Z0 + 5, Z1 - 5)
    if at('r', x, z) > 1.4 and at('w', x, z) > 1.6 and at('b', x, z) > .9 and at('w', x, z) < 60: g = near(Point(x, z)); out.setdefault('plate', []).append(f(x, z, ang(head(g['l'], g['l'].project(Point(x, z)))), rnd.uniform(.5, 1.1), rnd.uniform(.45, .8)))
out['plate'] = out['plate'][:420]
dash, solid = [], []
for r in R:
    if r['h'] < 2.6 or (r['way'] == 0 and r['h'] < 2.9): continue
    n = max(2 if r['way'] == 0 else 1, int(round(2*r['h']/3.3))) if r['way'] else max(2, int(round(2*r['h']/3.4)))
    for k in range(1, n):
        o = -r['h'] + 2*r['h']*k/n; full = quayside(r) and r['way'] == 0 and k*2 == n
        for s in np.arange(2, r['l'].length - 3, 3. if full else 5.2):
            p = r['l'].interpolate(s + 1.3); d = head(r['l'], s + 1.3); q = Point(p.x - d[1]*o, p.y + d[0]*o)
            if Z.contains(q) and jd(q) > r['h'] + 5 and cd(q) > 5 and at('r', q.x, q.y) < -.7: (solid if full else dash).append(f(q.x, q.y, ang(d)))
out['dash'], out['line'] = dash, solid
arrow = []
for r in R:
    if not quayside(r) or r['l'].length < 40: continue
    for s in np.arange(18, r['l'].length - 12, 46):
        p = r['l'].interpolate(s); d = head(r['l'], s)
        for o, g in ((r['h']*.5, 1), (-r['h']*.5, -1)) if r['way'] == 0 else ((0, r['way']),):
            q = Point(p.x - d[1]*o, p.y + d[0]*o)
            if jd(q) > 14 and cd(q) > 7 and Z.contains(q): arrow.append(f(q.x, q.y, ang(d*g)))
out['arrow'] = arrow
park = []
for r in R:
    if big(r) or r['h'] < 2.5 or r['l'].length < 16: continue
    side = 1 if rnd.rand() < .5 else -1
    for s in np.arange(9, r['l'].length - 9, 5.5):
        p = r['l'].interpolate(s); d = head(r['l'], s); o = (r['h'] - 1.02)*side; q = Point(p.x - d[1]*o, p.y + d[0]*o)
        if rnd.rand() < .8 and Z.contains(q) and jd(q) > 9 and cd(q) > 7 and at('b', q.x, q.y) > 1.5 and at('r', q.x, q.y) < -.8: park.append(f(q.x, q.y, ang(d if r['way'] >= 0 else -d) + (0 if r['way'] or side > 0 else np.pi)))
out['park'] = park
# walks: straight lines clear of everything above
c0 = np.array([[r['l'].interpolate(s).x, r['l'].interpolate(s).y] for r in R if big(r) for s in np.arange(0, r['l'].length, 8)]); ppl = []; tries = 0
def clear(a, b):
    n = max(2, int(np.hypot(*(b - a))/.35)); q = a + (b - a)*np.linspace(0, 1, n)[:, None]; return (at('r', *q.T) > .8).all() and (at('b', *q.T) > .7).all() and (at('w', *q.T) > 1.3).all() and all(free(*v, .32) for v in q)
while len(ppl) < 900 and tries < 60000:
    tries += 1; c = c0[rnd.randint(len(c0))] + rnd.normal(0, 13, 2)
    if not Z.contains(Point(c)) or not clear(c, c + .01): continue
    p = Point(c); r = near(p); d = head(r['l'], r['l'].project(p)); a = rnd.normal(0, .22) + (np.pi/2 if rnd.rand() < .12 else 0); d = np.array([d[0]*np.cos(a) - d[1]*np.sin(a), d[0]*np.sin(a) + d[1]*np.cos(a)])
    L = next((L for L in (rnd.uniform(20, 46), rnd.uniform(10, 20), rnd.uniform(7, 10)) if clear(c, c + d*L)), 0)
    if L: ppl.append(f(*c, *(c + d*L)))
    elif rnd.rand() < .07: ppl.append(f(*c, *(c + d*.02)))
out['people'] = ppl
json.dump(out, open(OUT, 'w'), separators=(',', ':'), ensure_ascii=False); print({k: len(v) for k, v in out.items()}, os.path.getsize(OUT)//1024, 'KB')
